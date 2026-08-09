import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
apiKey: "AIzaSyCk1J3zD1_0bSQHLZyYrEHBdARASdC9ups",
  authDomain: "ai-edutracker.firebaseapp.com",
  projectId: "ai-edutracker",
  storageBucket: "ai-edutracker.firebasestorage.app",
  messagingSenderId: "459759901660",
  appId: "1:459759901660:web:801cdda152cd75906a8d19",
  measurementId: "G-DKVT9LX5NE"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);