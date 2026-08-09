from flask import Flask, jsonify
from flask_cors import CORS
import firebase_admin
from firebase_admin import credentials, firestore

app = Flask(__name__)
CORS(app)

# Connect to Firebase using your private key
cred = credentials.Certificate("firebase-key.json")
firebase_admin.initialize_app(cred)
db = firestore.client()

@app.route('/api/test')
def test():
    return jsonify({"message": "Backend is working!"})

@app.route('/api/firebase-test')
def firebase_test():
    # Try writing a test document to Firestore
    db.collection('test').document('hello').set({'status': 'connected'})
    return jsonify({"message": "Firebase connected successfully!"})

if __name__ == '__main__':
    app.run(debug=True, port=5000)