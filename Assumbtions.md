# Assumptions and Business Rules

## Data Processing Assumptions

### Order ID Normalization

- **Rule**: Trim whitespace → Strip non-alphanumeric from ends → Convert to uppercase
- **Examples**:
  - `" Ord-001 "` → `"ORD-001"`
  - `"ord001"` → `"ORD-001"`
  - `"ORD-002."` → `"ORD-002"`
- **Rationale**: Handles common data entry variations while preserving core identifier

### Zone Normalization

- **Primary**: Use zones.csv canonical mappings (case-insensitive exact match)
- **Fallback**: Fuzzy string matching with 80% similarity threshold for typos
- **Final fallback**: Use original zone name if no match found
- **Examples**:
  - `"6 October"` → `"6th of October"` (exact mapping)
  - `"El Montazh"` → `"El Montazah"` (fuzzy match for typo)

### Duplicate Detection and Merging

- **Primary Key**: Normalized order ID
- **Deadline Conflicts**: Always keep the earliest deadline, log warning
- **Address Conflicts**: If addresses < 80% similar, log warning but continue
- **Field Merging**: Prefer non-empty values from any duplicate
- **Rationale**: Same order may be entered multiple times with slight variations

### Payment Type Normalization

- **Rule**: Case-insensitive check for "COD", everything else becomes "Prepaid"
- **Examples**: `"cod"` → `"COD"`, `"prepaid"` → `"Prepaid"`, `"cash"` → `"Prepaid"`
- **Assumption**: Only two payment types exist in the system

### Product Type Normalization

- **Rule**: Convert to lowercase for consistent matching
- **Examples**: `"Fragile"` → `"fragile"`, `"STANDARD"` → `"standard"`
- **Rationale**: Courier exclusions use lowercase matching

### Date Parsing

- **Supported Formats**:
  - `YYYY-MM-DD HH:MM` (ISO-like format)
  - `YYYY/MM/DD HH:MM` (slash-separated format)
- **Timezone**: All dates assumed to be in local timezone
- **Error Handling**: Throw descriptive error for unparseable dates

## Courier Assignment Logic

### Zone Coverage Rules

- **Matching Logic**: Order is assignable if courier covers EITHER city OR zoneHint
- **Normalization**: Both order zones and courier zones normalized before comparison
- **Rationale**: Provides flexibility - orders can match on city-level or specific zone

### Constraint Satisfaction (All Must Pass)

1. **Zone Coverage**: Courier must cover order's normalized city OR zoneHint
2. **Payment Acceptance**: COD orders require `acceptsCOD: true`
3. **Product Exclusions**: Order's productType must NOT be in courier's exclusions array
4. **Capacity Limits**: Current assigned weight + order weight ≤ dailyCapacity

### Tie-Breaking Rules (Applied in Strict Order)

1. **Priority**: Lower numeric value wins (1 beats 2 beats 3)
2. **Deadline Urgency**: Orders processed in deadline order (earliest first)
3. **Current Load**: Courier with lowest currently assigned weight wins
4. **Lexicographical**: Alphabetical courier ID as final deterministic tie-breaker

### Capacity Management

- **Unit**: Measured by total weight (not count of orders)
- **Real-time**: Capacity updated immediately when order is assigned
- **Enforcement**: Orders exceeding remaining capacity marked as unassigned

## Reconciliation Logic

### Order Matching

- **Key**: Normalized order ID used for all comparisons
- **Log Normalization**: Delivery log order IDs normalized using same rules
- **Case Handling**: `"Ord-001"` in log matches `"ORD-001"` in plan

### Discrepancy Detection Rules

#### Missing Orders

- **Definition**: Orders in assignments but not found in delivery log
- **Logic**: For each planned assignment, check if orderId exists in delivery logs

#### Unexpected Orders

- **Definition**: Orders in delivery log but not in clean orders or plan
- **Logic**: Log entries for orderIds not found in cleaned orders list

#### Duplicate Deliveries

- **Definition**: Same (orderId, courierId) pair appears multiple times in log
- **Logic**: Count occurrences of each order-courier combination
- **Reporting**: Report orderId once even if scanned multiple times

#### Late Deliveries

- **Definition**: Delivered after order deadline
- **Comparison**: deliveredAt > order.deadline (minute-level precision)
- **Timezone**: Assume all timestamps in same timezone

#### Misassigned Orders

- **Definition**: Order delivered by different courier than planned
- **Logic**: Compare log.courierId with planned assignment courierId
- **Note**: Also flagged as misassigned if unexpected (not in plan at all)

#### Overloaded Couriers

- **Definition**: Courier's actual delivered weight > dailyCapacity
- **Calculation**: Sum weights of all orders actually delivered by courier
- **Duplicate Handling**: Each order counted only once per courier

### Timing Assumptions

- **Same Day**: All processing assumes same-day delivery operations
- **Deadline Precision**: Minute-level comparison (seconds ignored)
- **Business Hours**: No assumptions about delivery time windows

## Data Quality Assumptions

### Input File Formats

- **JSON**: Must be valid JSON syntax
- **CSV**: Simple comma-separated with optional quotes around values
- **Encoding**: UTF-8 encoding assumed for all files
- **Required Fields**: All specified fields must be present (can be empty)

### Error Recovery Strategy

- **Fail Fast**: Critical errors (file not found, invalid JSON) stop processing
- **Warn and Continue**: Data quality issues logged as warnings, processing continues
- **Graceful Degradation**: Invalid orders skipped, valid ones processed

### Business Logic Constraints

- **Single Assignment**: Each order assigned to exactly one courier (or marked unassigned)
- **No Splitting**: Orders cannot be divided across multiple couriers
- **Capacity Strict**: Hard capacity limits enforced, no overbooking allowed
- **Deterministic**: Same input files always produce identical output

## Implementation-Specific Decisions

### String Similarity Algorithm

- **Choice**: Levenshtein distance with custom implementation
- **Threshold**: 80% similarity for fuzzy matching (zones and addresses)
- **Performance**: O(n×m) where n,m are string lengths
- **Rationale**: Good balance of accuracy and simplicity without external dependencies

### Memory vs Performance Trade-offs

- **Approach**: Load all data into memory for fast lookup operations
- **Data Structures**: Maps for O(1) lookups, Arrays for ordered processing
- **Assumption**: Dataset fits comfortably in available system memory
- **Scalability**: Suitable for thousands of orders/couriers, not millions

### Output Formatting

- **JSON**: Pretty-printed with 2-space indentation
- **Sorting**: All arrays sorted alphabetically by relevant ID for determinism
- **Precision**: Dates serialized as ISO strings, weights as numbers
- **Warnings**: Optional warnings array only included if warnings exist

### File I/O Strategy

- **Synchronous**: Use sync file operations for simplicity
- **Error Handling**: Let Node.js throw natural file system errors
- **Atomic Writes**: Write complete files in single operations
- **Backup**: No backup/recovery mechanisms implemented
