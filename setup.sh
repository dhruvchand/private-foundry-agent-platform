#!/bin/bash

echo "🚀 Setting up Developer Portal..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js from https://nodejs.org/"
    exit 1
fi

# Check if npm is installed
if ! command -v npm &> /dev/null; then
    echo "❌ npm is not installed. Please install npm."
    exit 1
fi

echo "✅ Node.js and npm are installed"

# Install dependencies
echo "📦 Installing dependencies..."
npm install

# Check if .env file exists
if [ ! -f ".env" ]; then
    echo "📝 Creating .env file from template..."
    cp .env.example .env
    echo "⚠️  Please edit .env file with your API keys and configuration"
else
    echo "✅ .env file already exists"
fi

echo "
🎉 Setup complete!

Next steps:
1. Edit .env file with your API keys:
   - GitHub Personal Access Token
   - Azure Foundry API Key and Endpoint
   - Repository details

2. Start the development server:
   npm run dev

3. Open your browser to:
   http://localhost:3000

Need help? Check the README.md file for detailed instructions.
"