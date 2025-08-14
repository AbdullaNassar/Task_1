# AI Usage Notes

# I used GPT-5 to understand the business domain and Claude.ai to implement the task.

## How I Used AI Assistance Effectively

### 1. Initial System Architecture Design

**Prompt Used:**

> "I need to design a Node.js logistics system that cleans messy order data, assigns orders to couriers with multiple constraints, and reconciles planned vs actual deliveries. What's the best class structure and processing pipeline approach? I want to avoid external dependencies."

**AI Contribution:**

- Suggested single `LogisticsProcessor` class with clear method separation
- Recommended processing pipeline: load → clean → assign → reconcile
- Proposed using Maps for efficient lookups and duplicate detection
- Suggested organizing methods by logical sections (cleaning, assignment, reconciliation)

**What I Changed:**

- Enhanced the data cleaning logic with more sophisticated duplicate merging than AI initially suggested
- Added more detailed logging and progress indicators throughout the pipeline
- Implemented custom string similarity algorithm instead of using external library suggestion

### 2. Complex Constraint Satisfaction Algorithm

**Prompt Used:**

> "I need to implement courier assignment with multiple hard constraints (zone coverage, COD acceptance, product exclusions, capacity) plus tie-breaker rules (priority, deadline, current load, courier ID). Show me an efficient algorithm that processes orders optimally."

**AI Contribution:**

- Provided the constraint filtering approach using `filter()` and `some()`
- Suggested processing orders in deadline order to handle "tightest deadline" rule elegantly
- Recommended using Map to track courier loads in real-time during assignment
- Showed how to implement multi-criteria sorting with JavaScript's sort comparator

**What I Changed:**

- AI initially suggested separate loops for each tie-breaker, but I combined them into a single sort comparator for better performance
- Added more robust capacity validation with better error messages
- Enhanced the zone matching logic to handle both city AND zoneHint matching

### 3. Reconciliation Logic Implementation

**Prompt Used:**

> "For reconciliation, I need to efficiently detect: missing orders, unexpected deliveries, duplicates, late deliveries, misassignments, and capacity violations. What's the best data structure approach to process delivery logs against the plan?"

**AI Contribution:**

- Suggested creating lookup Maps from the plan for O(1) order matching
- Recommended using Set to track delivered orders for missing detection
- Provided the pattern for duplicate detection using composite keys (orderId-courierId)
- Showed how to accumulate courier loads from actual deliveries

**Major AI Error I Fixed:**

- **AI Got This Wrong:** AI initially suggested detecting duplicates by just counting order IDs, but the business requirement is to detect duplicate scans of the same (orderId, courierId) pair. A single order delivered by different couriers is not a duplicate.
- **My Fix:** I created composite keys `${orderId}-${courierId}` and counted occurrences of these pairs instead.

**Other Changes:**

- Added more sophisticated late delivery detection with proper date comparison
- Enhanced capacity violation logic to handle edge cases (orders delivered by unplanned couriers)
- Improved the misassignment detection to handle unexpected orders properly

## Development Process and AI Interaction

### Most Valuable AI Contributions

1. **Algorithm Structure Guidance**: AI excelled at suggesting overall approaches and data structures
2. **Code Organization**: Helped design clean separation of concerns between different processing phases
3. **Edge Case Identification**: AI was good at reminding me about null checks and error handling scenarios
4. **JavaScript Idioms**: Provided efficient use of Map, Set, Array methods for data processing
