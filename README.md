# 🚀 Developer Portal

A web-based developer portal that automatically creates GitHub branches and generates AI-powered content using Azure Foundry models. Perfect for rapid prototyping and code generation workflows.

## ✨ Features

- **Task-driven Development**: Specify a task and get a complete branch with generated code
- **GitHub Integration**: Automatic branch creation, file commits, and Codespace links
- **Azure Foundry AI**: Leverage your private foundry models for code generation
- **Multiple Languages**: Support for JavaScript, Python, HTML, CSS, Markdown, JSON, and more
- **Modern UI**: Clean, responsive web interface with real-time feedback
- **Batch Operations**: Generate multiple files and a README in one workflow

## 🛠️ Quick Start

### Prerequisites

- Node.js (v14 or higher)
- npm or yarn
- GitHub Personal Access Token
- Azure Foundry API access

### Installation

1. **Clone or download this repository**
   ```bash
   git clone <repository-url>
   cd developer-portal
   ```

2. **Run the setup script**
   
   **Windows:**
   ```cmd
   setup.bat
   ```
   
   **Mac/Linux:**
   ```bash
   chmod +x setup.sh
   ./setup.sh
   ```

3. **Configure your environment**
   
   Edit the `.env` file with your credentials:
   ```env
   # GitHub Configuration
   GITHUB_TOKEN=ghp_your_github_personal_access_token_here
   GITHUB_OWNER=your_github_username
   GITHUB_REPO=your_repository_name

   # Azure Foundry Configuration
   FOUNDRY_ENDPOINT=https://your-foundry-endpoint.azure.com/v1
   FOUNDRY_API_KEY=your_azure_foundry_api_key_here
   FOUNDRY_MODEL_NAME=your_deployed_model_name

   # Server Configuration
   PORT=3000
   ```

4. **Start the development server**
   ```bash
   npm run dev
   ```

5. **Open your browser**
   
   Navigate to `http://localhost:3000`

## 🔑 API Keys Setup

### GitHub Personal Access Token

1. Go to GitHub Settings → Developer settings → Personal access tokens
2. Click "Generate new token (classic)"
3. Select the following scopes:
   - `repo` (Full control of private repositories)
   - `workflow` (Update GitHub Action workflows)
4. Copy the token to your `.env` file

### Azure Foundry Configuration

1. **Endpoint**: Your Azure Foundry deployment URL
   - Format: `https://your-foundry-endpoint.azure.com/v1`
2. **API Key**: Your Azure Foundry API key
3. **Model Name**: The name of your deployed model

## 📖 Usage

### Creating a New Task

1. **Enter Task Name**: Use kebab-case (e.g., `add-user-authentication`)
2. **Describe Your Task**: Be specific about what you want implemented
3. **Select Content Type**: Choose the primary programming language
4. **Submit**: The portal will:
   - Create a new branch with your task name
   - Generate relevant code using AI
   - Commit files to the branch
   - Provide Codespace and branch links

### Example Workflow

**Task Name:** `user-registration-form`

**Description:** `Create a user registration form with validation, including fields for name, email, password, and confirm password. Include client-side validation and error messages.`

**Result:** 
- New branch: `user-registration-form`
- Generated files: HTML form, CSS styling, JavaScript validation
- README with documentation
- Codespace link for immediate development

## 📁 Project Structure

```
developer-portal/
├── public/                 # Static web files
│   ├── index.html         # Main web interface
│   ├── styles.css         # UI styling
│   └── script.js          # Frontend JavaScript
├── src/                   # Backend services
│   ├── githubService.js   # GitHub API integration
│   └── foundryService.js  # Azure Foundry integration
├── server.js              # Main Express server
├── package.json           # Dependencies and scripts
├── .env.example          # Environment template
├── setup.sh              # Unix setup script
├── setup.bat             # Windows setup script
└── README.md             # This file
```

## 🌐 API Endpoints

### `POST /api/create-task`
Create a new task with AI-generated content.

**Request Body:**
```json
{
  "taskName": "user-authentication",
  "taskDescription": "Implement JWT-based user authentication",
  "fileType": "javascript"
}
```

**Response:**
```json
{
  "success": true,
  "branchName": "user-authentication",
  "codespaceUrl": "https://codespaces.new/owner/repo?ref=user-authentication",
  "branchUrl": "https://github.com/owner/repo/tree/user-authentication",
  "filesCreated": 3,
  "files": ["auth.js", "middleware.js", "README.md"]
}
```

### `GET /api/health`
Check service health and connections.

### `GET /api/repo-info`
Get repository information and recent branches.

### `GET /api/branches`
List all repository branches.

## 🔧 Configuration Options

### Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `GITHUB_TOKEN` | GitHub Personal Access Token | ✅ |
| `GITHUB_OWNER` | GitHub username/organization | ✅ |
| `GITHUB_REPO` | Repository name | ✅ |
| `FOUNDRY_ENDPOINT` | Azure Foundry API endpoint | ✅ |
| `FOUNDRY_API_KEY` | Azure Foundry API key | ✅ |
| `FOUNDRY_MODEL_NAME` | Deployed model name | ✅ |
| `PORT` | Server port (default: 3000) | ❌ |
| `NODE_ENV` | Environment mode | ❌ |

### Supported File Types

- **JavaScript**: Modern ES6+ with proper error handling
- **Python**: PEP 8 compliant with type hints and docstrings
- **HTML**: Semantic HTML5 with embedded CSS/JS
- **CSS**: Modern CSS with flexbox/grid and responsiveness
- **Markdown**: Well-structured documentation
- **JSON**: Properly formatted configuration files
- **Other**: Auto-detected based on task requirements

## 🚨 Troubleshooting

### Common Issues

**1. "Branch already exists" Error**
- Solution: Choose a different task name or delete the existing branch

**2. "Failed to generate content" Error**
- Check your Azure Foundry API key and endpoint
- Ensure your model is deployed and accessible
- Verify network connectivity

**3. "Repository not found" Error**
- Verify GitHub token has correct permissions
- Check repository owner and name in `.env`
- Ensure repository exists and is accessible

**4. Connection Timeout**
- Increase timeout in foundryService.js if needed
- Check network stability and API availability

### Debug Mode

Enable detailed logging by setting:
```env
NODE_ENV=development
```

### Testing API Connections

Test your configurations:

1. **Health Check**: `GET http://localhost:3000/api/health`
2. **Repository Info**: `GET http://localhost:3000/api/repo-info`

## 🔒 Security Considerations

- Store API keys securely in `.env` (never commit to version control)
- Use environment-specific configurations for production
- Regularly rotate API keys
- Limit GitHub token permissions to minimum required scopes
- Consider rate limiting for production deployments

## 📈 Production Deployment

### Environment Setup

1. Use production-grade environment variables
2. Set `NODE_ENV=production`
3. Configure proper logging and monitoring
4. Set up HTTPS with SSL certificates
5. Implement rate limiting and authentication

### Recommended Services

- **Hosting**: Heroku, Vercel, Railway, or AWS
- **Environment**: Docker container or Node.js runtime
- **Monitoring**: Application performance monitoring (APM)
- **Logging**: Structured logging with log aggregation

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details.

## 🆘 Support

For issues and questions:
1. Check the troubleshooting section above
2. Review API documentation
3. Create an issue in the repository
4. Check Azure Foundry and GitHub API documentation

---

**Made with ❤️ for developers who love automation!**