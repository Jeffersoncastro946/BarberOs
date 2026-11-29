// Runs before each test file, before app modules are imported.
process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-0001';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-test-refresh-secret-01';
process.env.BOOKING_LINK_SECRET ??= 'test-booking-secret-test-booking-secret-1';
process.env.REMINDERS_ENABLED = 'false';
