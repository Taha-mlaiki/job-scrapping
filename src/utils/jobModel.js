// src/utils/JobModel.js
import mongoose from 'mongoose';

const jobSchema = new mongoose.Schema({
  // We use your 'id' as the main, unique identifier
  id: {
    type: String,
    required: true,
    unique: true, // Prevents duplicate jobs
    index: true,  // Makes searching by ID fast
  },
  source: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String },
  url: { type: String, unique: true }, // URLs should also be unique
  email: { type: String },
  motivation: { type: String },
}, {
  // This automatically adds `createdAt` and `updatedAt` fields
  timestamps: true 
});

// This creates the "jobs" collection in your database
export const Job = mongoose.model('Job', jobSchema);