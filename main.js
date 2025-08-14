const fs = require("fs");
const path = require("path");

// create output folder
const outputDir = path.join(__dirname, "output");
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir);
}

class LogisticsProcessor {
  constructor() {
    // We'll store our data here
    this.zoneMappings = new Map();
    this.orders = [];
    this.couriers = [];
    this.deliveryLogs = [];
  }

  // === STEP A: DATA CLEANING METHODS ===

  /**
   * Load zone normalization mappings from zones.csv
   */
  loadZoneMappings(zonesFile) {
    console.log(`Loading zone mappings from ${zonesFile}...`);

    const csvData = fs.readFileSync(zonesFile, "utf8");
    const lines = csvData.split("\n").filter((line) => line.trim());

    // Skip header line
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      // Parse CSV line - handle quoted values
      const matches = line.match(/^"([^"]+)","([^"]+)"$/);
      if (matches) {
        const raw = matches[1].trim();
        const canonical = matches[2].trim();
        this.zoneMappings.set(raw.toLowerCase(), canonical);
      }
    }

    console.log(`Zone mappings loaded: ${this.zoneMappings.size} mappings`);
  }

  /**
   * Calculate string similarity for fuzzy matching
   */
  calculateSimilarity(str1, str2) {
    const len1 = str1.length;
    const len2 = str2.length;

    if (len1 === 0) return len2 === 0 ? 1 : 0;
    if (len2 === 0) return 0;

    // Simple similarity calculation
    const matrix = Array(len1 + 1)
      .fill()
      .map(() => Array(len2 + 1).fill(0));

    for (let i = 0; i <= len1; i++) matrix[i][0] = i;
    for (let j = 0; j <= len2; j++) matrix[0][j] = j;

    for (let i = 1; i <= len1; i++) {
      for (let j = 1; j <= len2; j++) {
        const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1, // deletion
          matrix[i][j - 1] + 1, // insertion
          matrix[i - 1][j - 1] + cost // substitution
        );
      }
    }

    const maxLen = Math.max(len1, len2);
    return (maxLen - matrix[len1][len2]) / maxLen;
  }

  /**
   * Normalize a zone name using the mappings
   */
  normalizeZone(zone) {
    const zoneLower = zone.trim().toLowerCase();

    // Direct mapping first
    if (this.zoneMappings.has(zoneLower)) {
      return this.zoneMappings.get(zoneLower);
    }

    // Fuzzy matching for typos (80% similarity threshold)
    let bestMatch = null;
    let bestSimilarity = 0;

    for (const [raw, canonical] of this.zoneMappings.entries()) {
      const similarity = this.calculateSimilarity(zoneLower, raw);
      if (similarity > bestSimilarity && similarity >= 0.8) {
        bestSimilarity = similarity;
        bestMatch = canonical;
      }
    }

    return bestMatch || zone.trim();
  }

  /**
   * Normalize order ID: trim, uppercase, strip non-alphanumerics at ends
   */
  normalizeOrderId(orderId) {
    return orderId
      .trim()
      .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "") // Remove non-alphanumeric from ends
      .toUpperCase();
  }

  /**
   * Parse deadline from various date formats
   */
  parseDeadline(deadlineStr) {
    const cleaned = deadlineStr.trim();

    // Try YYYY-MM-DD HH:MM format
    let match = cleaned.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
    if (match) {
      const [, year, month, day, hour, minute] = match;
      return new Date(year, month - 1, day, hour, minute);
    }

    // Try YYYY/MM/DD HH:MM format
    match = cleaned.match(/^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})$/);
    if (match) {
      const [, year, month, day, hour, minute] = match;
      return new Date(year, month - 1, day, hour, minute);
    }

    throw new Error(`Unable to parse deadline: ${deadlineStr}`);
  }

  /**
   * Normalize payment type to COD or Prepaid
   */
  normalizePaymentType(paymentType) {
    const normalized = paymentType.trim().toLowerCase();
    return normalized === "cod" ? "COD" : "Prepaid";
  }

  /**
   * Normalize product type to lowercase
   */
  normalizeProductType(productType) {
    return productType.trim().toLowerCase();
  }

  /**
   * Check if two addresses are similar (for duplicate detection)
   */
  addressesSimilar(addr1, addr2, threshold = 0.8) {
    const normalize = (addr) =>
      addr
        .toLowerCase()
        .replace(/[^\w\s]/g, "")
        .trim();
    const addr1Norm = normalize(addr1);
    const addr2Norm = normalize(addr2);
    return this.calculateSimilarity(addr1Norm, addr2Norm) >= threshold;
  }

  /**
   * Load and clean orders from orders.json
   */
  loadAndCleanOrders(ordersFile) {
    console.log(`Loading and cleaning orders from ${ordersFile}...`);

    // Read the file
    const rawData = fs.readFileSync(ordersFile, "utf8");
    const rawOrders = JSON.parse(rawData);

    console.log(`Found ${rawOrders.length} raw orders`);

    const cleanedOrders = new Map(); // Use Map to handle duplicates by normalized ID
    const warnings = [];

    for (const rawOrder of rawOrders) {
      try {
        // Normalize all fields
        const normalizedId = this.normalizeOrderId(rawOrder.orderId);
        const normalizedCity = this.normalizeZone(rawOrder.city);
        const normalizedZoneHint = this.normalizeZone(rawOrder.zoneHint);
        const normalizedPayment = this.normalizePaymentType(
          rawOrder.paymentType
        );
        const normalizedProduct = this.normalizeProductType(
          rawOrder.productType
        );
        const weight = parseFloat(rawOrder.weight) || 0;
        const deadline = this.parseDeadline(rawOrder.deadline);

        const cleanOrder = {
          orderId: normalizedId,
          city: normalizedCity,
          zoneHint: normalizedZoneHint,
          address: rawOrder.address.trim(),
          paymentType: normalizedPayment,
          productType: normalizedProduct,
          weight: weight,
          deadline: deadline,
        };

        // Handle duplicates
        if (cleanedOrders.has(normalizedId)) {
          const existing = cleanedOrders.get(normalizedId);

          // Check for conflicting deadlines - keep earliest
          if (existing.deadline.getTime() !== deadline.getTime()) {
            const earliestDeadline =
              existing.deadline < deadline ? existing.deadline : deadline;
            cleanOrder.deadline = earliestDeadline;
            warnings.push(
              `Order ${normalizedId}: conflicting deadlines, kept earliest (${earliestDeadline
                .toISOString()
                .slice(0, 16)
                .replace("T", " ")})`
            );
          }

          // Check for conflicting addresses
          if (!this.addressesSimilar(existing.address, cleanOrder.address)) {
            warnings.push(
              `Order ${normalizedId}: conflicting addresses - "${existing.address}" vs "${cleanOrder.address}"`
            );
          }

          // Merge: prefer non-empty fields from either order
          const merged = { ...existing };
          Object.keys(cleanOrder).forEach((key) => {
            if (
              key !== "deadline" &&
              cleanOrder[key] &&
              (!existing[key] || existing[key] === "")
            ) {
              merged[key] = cleanOrder[key];
            }
          });

          cleanedOrders.set(normalizedId, merged);
        } else {
          cleanedOrders.set(normalizedId, cleanOrder);
        }
      } catch (error) {
        warnings.push(
          `Failed to process order ${rawOrder.orderId}: ${error.message}`
        );
        console.warn(
          `⚠️  Failed to process order ${rawOrder.orderId}:`,
          error.message
        );
      }
    }

    // Convert Map to array and store
    this.orders = Array.from(cleanedOrders.values());

    // Sort orders by ID for deterministic output
    this.orders.sort((a, b) => a.orderId.localeCompare(b.orderId));

    console.log(
      `Cleaned orders: ${this.orders.length} (removed ${
        rawOrders.length - this.orders.length
      } duplicates)`
    );

    if (warnings.length > 0) {
      console.log(`⚠️  Generated ${warnings.length} warnings during cleaning`);
    }

    return { orders: this.orders, warnings };
  }

  // === STEP B: COURIER ASSIGNMENT METHODS ===

  /**
   * Load couriers from couriers.json
   */
  loadCouriers(couriersFile) {
    console.log(`Loading couriers from ${couriersFile}...`);

    const rawData = fs.readFileSync(couriersFile, "utf8");
    this.couriers = JSON.parse(rawData);

    console.log(`Loaded ${this.couriers.length} couriers`);
    return this.couriers;
  }

  /**
   * Check if a courier can handle a specific order
   */
  canCourierHandleOrder(courier, order) {
    // Check zone coverage - either city OR zoneHint must match
    const coversZone = courier.zonesCovered.some(
      (zone) =>
        this.normalizeZone(zone) === order.city ||
        this.normalizeZone(zone) === order.zoneHint
    );
    if (!coversZone) return false;

    // Check COD acceptance
    if (order.paymentType === "COD" && !courier.acceptsCOD) return false;

    // Check exclusions
    if (courier.exclusions.includes(order.productType)) return false;

    return true;
  }

  /**
   * Plan optimal courier assignments
   */
  planAssignments() {
    console.log("Planning courier assignments...");

    const assignments = [];
    const unassigned = [];
    const courierLoads = new Map();

    // Initialize courier loads
    this.couriers.forEach((courier) => {
      courierLoads.set(courier.courierId, 0);
    });

    // Sort orders by deadline for processing (tightest deadline first)
    const sortedOrders = [...this.orders].sort(
      (a, b) => a.deadline - b.deadline
    );

    for (const order of sortedOrders) {
      // Find eligible couriers
      const eligibleCouriers = this.couriers.filter((courier) => {
        if (!this.canCourierHandleOrder(courier, order)) return false;
        const currentLoad = courierLoads.get(courier.courierId);
        return currentLoad + order.weight <= courier.dailyCapacity;
      });

      if (eligibleCouriers.length === 0) {
        unassigned.push({
          orderId: order.orderId,
          reason: "no_supported_courier_or_capacity",
        });
        continue;
      }

      // Apply tie-breaker rules
      eligibleCouriers.sort((a, b) => {
        // 1. Lower priority value (1 beats 2)
        if (a.priority !== b.priority) return a.priority - b.priority;

        // 2. Tightest deadline (handled by processing in deadline order)

        // 3. Lowest current assigned load
        const loadA = courierLoads.get(a.courierId);
        const loadB = courierLoads.get(b.courierId);
        if (loadA !== loadB) return loadA - loadB;

        // 4. Lexicographical courierId
        return a.courierId.localeCompare(b.courierId);
      });

      // Assign to best courier
      const selectedCourier = eligibleCouriers[0];
      assignments.push({
        orderId: order.orderId,
        courierId: selectedCourier.courierId,
      });

      // Update courier load
      courierLoads.set(
        selectedCourier.courierId,
        courierLoads.get(selectedCourier.courierId) + order.weight
      );
    }

    // Prepare capacity usage
    const capacityUsage = this.couriers
      .map((courier) => ({
        courierId: courier.courierId,
        totalWeight: courierLoads.get(courier.courierId),
      }))
      .sort((a, b) => a.courierId.localeCompare(b.courierId));

    // Sort for deterministic output
    assignments.sort((a, b) => a.orderId.localeCompare(b.orderId));
    unassigned.sort((a, b) => a.orderId.localeCompare(b.orderId));

    console.log(
      `Planned ${assignments.length} assignments, ${unassigned.length} unassigned`
    );

    return { assignments, unassigned, capacityUsage };
  }

  // === STEP C: RECONCILIATION METHODS ===

  /**
   * Load delivery logs from log.csv
   */
  loadDeliveryLogs(logFile) {
    console.log(`Loading delivery logs from ${logFile}...`);

    const csvData = fs.readFileSync(logFile, "utf8");
    const lines = csvData.split("\n").filter((line) => line.trim());

    this.deliveryLogs = [];

    // Skip header if present
    const startIdx =
      lines[0] && lines[0].toLowerCase().includes("orderid") ? 1 : 0;

    for (let i = startIdx; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const parts = line.split(",");
      if (parts.length >= 3) {
        try {
          this.deliveryLogs.push({
            orderId: this.normalizeOrderId(parts[0].trim()),
            courierId: parts[1].trim(),
            deliveredAt: this.parseDeadline(parts[2].trim()),
          });
        } catch (error) {
          console.warn(
            `⚠️  Failed to parse log line: ${line} - ${error.message}`
          );
        }
      }
    }

    console.log(`Loaded ${this.deliveryLogs.length} delivery log entries`);
    return this.deliveryLogs;
  }

  /**
   * Reconcile planned assignments vs actual deliveries
   */
  reconcile(planData) {
    console.log("Reconciling plan vs actual deliveries...");

    const result = {
      missing: [],
      unexpected: [],
      duplicate: [],
      late: [],
      misassigned: [],
      overloadedCouriers: [],
    };

    // Create lookup maps for efficient processing
    const plannedOrders = new Map(
      planData.assignments.map((a) => [a.orderId, a.courierId])
    );
    const orderDeadlines = new Map(
      this.orders.map((o) => [o.orderId, o.deadline])
    );
    const orderWeights = new Map(this.orders.map((o) => [o.orderId, o.weight]));
    const courierCapacities = new Map(
      this.couriers.map((c) => [c.courierId, c.dailyCapacity])
    );

    // Track deliveries and courier loads
    const deliveredOrders = new Set();
    const courierActualLoads = new Map();
    const deliveryCount = new Map(); // For duplicate detection

    // Process delivery logs
    for (const log of this.deliveryLogs) {
      // Track delivery counts for duplicate detection
      const logKey = `${log.orderId}-${log.courierId}`;
      deliveryCount.set(logKey, (deliveryCount.get(logKey) || 0) + 1);

      deliveredOrders.add(log.orderId);

      // Check if order was planned
      if (!plannedOrders.has(log.orderId)) {
        if (!result.unexpected.includes(log.orderId)) {
          result.unexpected.push(log.orderId);
        }
        continue;
      }

      // Check for misassignment
      if (plannedOrders.get(log.orderId) !== log.courierId) {
        if (!result.misassigned.includes(log.orderId)) {
          result.misassigned.push(log.orderId);
        }
      }

      // Check for late delivery
      const deadline = orderDeadlines.get(log.orderId);
      if (deadline && log.deliveredAt > deadline) {
        if (!result.late.includes(log.orderId)) {
          result.late.push(log.orderId);
        }
      }

      // Track courier actual load (only count each order once per courier)
      if (deliveryCount.get(logKey) === 1) {
        const weight = orderWeights.get(log.orderId) || 0;
        courierActualLoads.set(
          log.courierId,
          (courierActualLoads.get(log.courierId) || 0) + weight
        );
      }
    }

    // Find missing orders (planned but not delivered)
    for (const assignment of planData.assignments) {
      if (!deliveredOrders.has(assignment.orderId)) {
        result.missing.push(assignment.orderId);
      }
    }

    // Find duplicates (same order-courier pair delivered multiple times)
    for (const [logKey, count] of deliveryCount.entries()) {
      if (count > 1) {
        const orderId = logKey.split("-")[0];
        if (!result.duplicate.includes(orderId)) {
          result.duplicate.push(orderId);
        }
      }
    }

    // Find overloaded couriers
    for (const [courierId, actualLoad] of courierActualLoads.entries()) {
      const capacity = courierCapacities.get(courierId) || Infinity;
      if (actualLoad > capacity) {
        result.overloadedCouriers.push(courierId);
      }
    }

    // Sort all arrays for deterministic output
    Object.values(result).forEach((arr) => arr.sort());

    console.log(
      `Reconciliation results: ${result.missing.length} missing, ${result.unexpected.length} unexpected, ${result.duplicate.length} duplicates, ${result.late.length} late, ${result.misassigned.length} misassigned, ${result.overloadedCouriers.length} overloaded`
    );

    return result;
  }

  // === MAIN PROCESSING PIPELINE ===

  /**
   * Main processing function - orchestrates the entire workflow
   */
  process() {
    console.log("🚀 Starting logistics cleanup and reconciliation...");
    console.log("=".repeat(50));

    try {
      // Step 1: Load zone mappings
      this.loadZoneMappings("zones.csv");

      // Step 2: Clean orders
      const cleanResult = this.loadAndCleanOrders("orders.json");

      // Save clean orders
      const cleanOrdersOutput = { orders: cleanResult.orders };
      if (cleanResult.warnings.length > 0) {
        cleanOrdersOutput.warnings = cleanResult.warnings;
      }
      let filePath = path.join(outputDir, "clean_orders.json");
      fs.writeFileSync(filePath, JSON.stringify(cleanOrdersOutput, null, 2));
      console.log("✅ Saved clean_orders.json");

      // Step 3: Load couriers
      this.loadCouriers("couriers.json");

      // Step 4: Plan assignments
      const planData = this.planAssignments();

      // Save plan
      filePath = path.join(outputDir, "plan.json");
      fs.writeFileSync(filePath, JSON.stringify(planData, null, 2));
      console.log("✅ Saved plan.json");

      // Step 5: Load delivery logs
      this.loadDeliveryLogs("log.csv");

      // Step 6: Reconcile
      const reconciliation = this.reconcile(planData);

      // Save reconciliation
      filePath = path.join(outputDir, "reconciliation.json");
      fs.writeFileSync(filePath, JSON.stringify(reconciliation, null, 2));
      console.log("✅ Saved reconciliation.json");

      console.log("=".repeat(50));
      console.log("🎉 Processing complete! Generated files:");
      console.log("   - clean_orders.json");
      console.log("   - plan.json");
      console.log("   - reconciliation.json");
    } catch (error) {
      console.error("❌ Error during processing:", error.message);
      console.error(error.stack);
      process.exit(1);
    }
  }
}

// === ENTRY POINT ===

// Check if this file is being run directly (not imported)
if (require.main === module) {
  const processor = new LogisticsProcessor();
  processor.process();
}

// Export for testing
module.exports = LogisticsProcessor;
