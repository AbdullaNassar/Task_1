# Logistics Cleanup & Reconciliation System

A Node.js application that processes messy delivery order data, assigns couriers optimally, and reconciles planned vs actual deliveries.

## Quick Start

```bash
# Make sure you have Node.js 14+ installed
node --version

# Run the system (processes all input files and generates outputs)
npm start
# or
node main.js


## Output Files Generated

clean_orders.json - Normalized and deduplicated orders
plan.json - Optimal courier assignments with capacity usage
reconciliation.json - Discrepancies between plan and reality

## Performance Notes

- **Memory usage**: All data is loaded into memory for processing
- **Time complexity**: O(n×m) for assignment planning (n=orders, m=couriers)
- **Deterministic**: Same input files always produce identical output
- **Scalability**: Suitable for datasets up to thousands of orders/couriers


```
