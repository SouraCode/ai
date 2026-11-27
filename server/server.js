import dotenv from 'dotenv';
import app from './app.js';

dotenv.config();

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server launched successfully on port ${PORT}`);
  console.log(`Health check available at http://localhost:${PORT}/health`);
});
