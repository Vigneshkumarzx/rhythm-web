# Tests

```bash
cd tests
npm install
npm test             # page logic, no browser
npm run test:rules   # firestore.rules in the local emulator (needs Java)
```

Run `test:rules` before publishing `firestore.rules`. Firestore refuses an order that takes more than 1,000 steps to check, so the bag limits in `BAG_LIMIT` (rytham-core.js) come from these tests.
