// Shared settings (read from .env after dotenv has loaded)
module.exports = {
  // A booking request that hasn't paid its advance within this many minutes is released automatically
  PAYMENT_TIMEOUT_MINUTES: Number(process.env.PAYMENT_TIMEOUT_MINUTES) || 30,
  // Used for the "Open my dashboard" button in emails
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
};
