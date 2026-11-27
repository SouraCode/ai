import mongoose from 'mongoose';

let connectionPromise;

export const connectDB = async () => {
  const mongoURI = process.env.MONGODB_URI;

  if (!mongoURI) {
    throw new Error('MONGODB_URI environment variable is missing.');
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!connectionPromise) {
    mongoose.set('strictQuery', false);
    connectionPromise = mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 10000
    });
  }

  try {
    return await connectionPromise;
  } finally {
    connectionPromise = undefined;
  }
};
