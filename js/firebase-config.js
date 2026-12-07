// Import the functions you need from the SDKs (using CDN links for plain HTML/JS)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-analytics.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";

// Your web app's Firebase configuration from the user
const firebaseConfig = {
  apiKey: "AIzaSyAj9aGtVQ1KsOygBxR7xUidcitsqvZtKWY",
  authDomain: "mayo-7b4e2.firebaseapp.com",
  projectId: "mayo-7b4e2",
  storageBucket: "mayo-7b4e2.firebasestorage.app",
  messagingSenderId: "235096074872",
  appId: "1:235096074872:web:9d390e6be601ef17cddb8d",
  measurementId: "G-7KTJSYCJPJ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Analytics (Optional but good since you included it)
const analytics = getAnalytics(app);

// Initialize Firebase Authentication and get a reference to the service
export const auth = getAuth(app);
// Initialize Cloud Firestore and get a reference to the service
export const db = getFirestore(app);
// Initialize Cloud Storage and get a reference to the service
export const storage = getStorage(app);
