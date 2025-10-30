// src/utils/database.js
import mongoose from 'mongoose';

const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  throw new Error('MONGO_URI is not defined in .env file!');
}

export async function connectToDatabase() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('Database connected successfully.');
  } catch (err) {
    console.error('Database connection error:', err.message);
    throw err; // Stop the script if we can't connect
  }
}

export async function disconnectFromDatabase() {
  try {
    await mongoose.disconnect();
    console.log('Database disconnected.');
  } catch (err) {
    console.error('Error disconnecting from database:', err.message);
  }
}