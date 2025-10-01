require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');
const axios = require('axios');

const GitHubService = require('./src/githubService');
const GitHubCliService = require('./src/githubCliService');
const GitHubCliValidator = require('./src/githubCliValidator');
const AzureAgentService = require('./src/azureAgentService');
const FoundryService = require('./src/foundryService');
const AzureFoundryService = require('./src/azureFoundryService');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Serve static files
app.use(express.static('public'));

// Initialize services
let githubService;
let githubCliService;
let azureAgentService;
let azureFoundryService;

async function initializeServices() {
    try {
        githubService = new GitHubService(
            process.env.GITHUB_TOKEN,
            process.env.GITHUB_OWNER,
            process.env.GITHUB_REPO
        );

        githubCliService = new GitHubCliService(
            process.env.GITHUB_OWNER,
            process.env.GITHUB_REPO,
            process.env.GITHUB_TOKEN
        );

        // Initialize Azure Agent Service for compliance reviews
        if (process.env.AZURE_FOUNDRY_ENDPOINT && process.env.AZURE_AGENT_ID) {
            azureAgentService = new AzureAgentService(
                process.env.AZURE_AGENT_ENDPOINT || process.env.AZURE_FOUNDRY_ENDPOINT, // Fallback for endpoint
                process.env.AZURE_AGENT_API_KEY || 'not-needed-for-foundry', // API key not needed for Foundry
                process.env.AZURE_AGENT_ID,
                process.env.AZURE_AGENT_NAME || 'Compliance Agent',
                process.env.AZURE_FOUNDRY_ENDPOINT // This will enable SDK usage
            );
            console.log('✅ Azure Agent Service initialized for compliance reviews');
            console.log(`🤖 Using compliance agent: ${process.env.AZURE_AGENT_NAME} (${process.env.AZURE_AGENT_ID})`);
            console.log(`🏭 Azure AI Foundry endpoint: ${process.env.AZURE_FOUNDRY_ENDPOINT}`);
        } else {
            console.warn('⚠️ Azure Agent Service not configured - compliance reviews will be skipped');
            console.warn('💡 Please set AZURE_FOUNDRY_ENDPOINT and AZURE_AGENT_ID in .env file');
        }

        // Initialize Azure Foundry Service for model deployments
        if (process.env.AZURE_FOUNDRY_ENDPOINT) {
            azureFoundryService = new AzureFoundryService();
            console.log('✅ Azure Foundry Service initialized for model deployments');
        } else {
            console.warn('⚠️ Azure Foundry Service not configured - model selector will be disabled');
        }

        console.log('✅ Services initialized successfully');
        console.log('🔧 GitHub CLI service configured for GitHub Copilot integration');
        
        // Validate GitHub CLI setup
        await GitHubCliValidator.validateSetup();
        
    } catch (error) {
        console.error('❌ Failed to initialize services:', error.message);
        process.exit(1);
    }
}

// Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
    try {
        const repoInfo = await githubService.getRepoInfo();
        const agentTest = await azureAgentService.testConnection();

        res.json({
            status: 'healthy',
            services: {
                github: {
                    status: 'connected',
                    repository: repoInfo.fullName
                },
                azureAgent: agentTest
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        res.status(500).json({
            status: 'error',
            message: error.message
        });
    }
});

// Main task creation endpoint
app.post('/api/create-task', async (req, res) => {
    try {
        const { branchName, prompt } = req.body;

        // Validate input
        if (!branchName) {
            return res.status(400).json({
                error: 'Missing required field: branchName'
            });
        }

        // Validate branch name format
        const branchNameRegex = /^[a-z0-9-]+$/;
        if (!branchNameRegex.test(branchName)) {
            return res.status(400).json({
                error: 'Branch name must contain only lowercase letters, numbers, and hyphens'
            });
        }

        console.log(`🚀 Creating task for branch: "${branchName}"`);

        // Step 1: Check if branch already exists
        const branchExists = await githubService.branchExists(branchName);
        if (branchExists) {
            return res.status(400).json({
                error: `Branch "${branchName}" already exists. Please choose a different branch name.`
            });
        }

        // Step 2: Create the branch first
        console.log(`🌿 Creating branch "${branchName}"...`);
        await githubService.createBranch(branchName);

        // Step 3: Generate content using GitHub Copilot in Codespace
        const aiPrompt = prompt || branchName;
        console.log(`🤖 Using GitHub Copilot with prompt: "${aiPrompt}"`);
        const copilotResult = await githubCliService.generateWithCopilot(branchName, aiPrompt);

        // Debug: Log the raw copilot result structure
        console.log('🔍 DEBUG: Raw copilot result structure:');
        console.log('   Keys:', Object.keys(copilotResult || {}));
        console.log('   changedFiles exists:', 'changedFiles' in (copilotResult || {}));
        console.log('   changedFiles value:', copilotResult?.changedFiles ? 'Present' : 'Missing');
        console.log('   changedFiles type:', typeof copilotResult?.changedFiles);

        if (!copilotResult || !copilotResult.content) {
            return res.status(500).json({
                error: 'No content was generated by GitHub Copilot'
            });
        }

        console.log(`📝 Generated content with GitHub Copilot (${copilotResult.content.length} characters)`);
        console.log(`💾 Committed locally with message: "${copilotResult.commitMessage}"`);
        
        if (copilotResult.pushed) {
            console.log(`🚀 Successfully pushed to remote repository!`);
        } else if (copilotResult.pushError) {
            console.log(`⚠️ Push failed: ${copilotResult.pushError}`);
            console.log(`💡 Code is available in Codespace for manual push`);
        } else {
            console.log(`🚀 Code is ready in Codespace`);
        }

        // Step 4: Get compliance review if Azure Agent service is available
        let complianceReview = null;
        console.log('🔍 Checking compliance review prerequisites...');
        console.log(`   Azure Agent Service available: ${!!azureAgentService}`);
        console.log(`   Changed files available: ${!!copilotResult.changedFiles}`);
        console.log(`   Changed files length: ${copilotResult.changedFiles ? copilotResult.changedFiles.length : 'N/A'}`);
        console.log(`   Changed files type: ${typeof copilotResult.changedFiles}`);
        console.log(`   Changed files value: ${copilotResult.changedFiles ? JSON.stringify(copilotResult.changedFiles).substring(0, 100) + '...' : 'undefined'}`);
        
        if (azureAgentService && copilotResult.changedFiles) {
            try {
                console.log('🔍 Requesting compliance review from Azure Agent...');
                console.log(`📄 Changed files preview: ${copilotResult.changedFiles.substring(0, 200)}...`);
                const reviewResult = await azureAgentService.getComplianceReview(copilotResult.changedFiles);
                if (reviewResult.success) {
                    complianceReview = reviewResult.review;
                    console.log(`✅ Compliance review completed - Score: ${complianceReview.overallScore}/10`);
                } else {
                    console.warn('⚠️ Compliance review failed:', reviewResult.error);
                    console.log('📋 Raw response:', reviewResult.rawResponse);
                }
            } catch (error) {
                console.warn('⚠️ Compliance review error:', error.message);
                console.error('Full error:', error);
            }
        } else {
            if (!azureAgentService) {
                console.warn('⚠️ Azure Agent Service not available');
            }
            if (!copilotResult.changedFiles) {
                console.warn('⚠️ No changed files found in copilot result');
                console.log('📋 Copilot result keys:', Object.keys(copilotResult));
            }
        }

        // The Codespace URL comes from the GitHub CLI service
        const codespaceUrl = copilotResult.codespace.url;
        const branchUrl = githubService.getBranchUrl(branchName);

        console.log('✅ Task completed successfully with GitHub Copilot!');

        // Send response
        res.json({
            success: true,
            branchName: branchName,
            codespaceUrl,
            branchUrl,
            generationMethod: 'github-copilot-cli',
            codespaceName: copilotResult.codespace.name,
            prompt: aiPrompt,
            commitMessage: copilotResult.commitMessage,
            copilotOutput: copilotResult.content.substring(0, 500) + '...', // First 500 chars for preview
            pushed: copilotResult.pushed || false,
            pushError: copilotResult.pushError || null,
            localOnly: copilotResult.localOnly,
            files: copilotResult.commitMessage ? ['Generated files committed locally'] : ['No files generated - check Copilot output'],
            complianceReview: complianceReview,
            message: 'Code generated and committed locally in Codespace. Click "Open in Codespace" to see the results!'
        });

    } catch (error) {
        console.error('❌ Error in task creation:', error.message);
        
        res.status(500).json({
            error: error.message || 'An unexpected error occurred'
        });
    }
});

// Test compliance review endpoint
app.post('/api/test-compliance', async (req, res) => {
    try {
        if (!azureAgentService) {
            return res.status(400).json({
                error: 'Azure Agent Service not configured. Please check your .env file.'
            });
        }

        const { testCode } = req.body;
        const sampleCode = testCode || `
===== FILE: test.py =====
import os
password = "hardcoded123"  # Security issue
def calculate(a, b):
    return a / b  # No error handling
===== END OF test.py =====

===== FILE: app.js =====
const express = require('express');
const app = express();
app.get('/', (req, res) => {
    res.send('Hello World');  // No input validation
});
app.listen(3000);  // No error handling
===== END OF app.js =====
        `;

        console.log('🧪 Testing compliance review with sample code...');
        const reviewResult = await azureAgentService.getComplianceReview(sampleCode);

        if (reviewResult.success) {
            console.log(`✅ Compliance review test successful - Score: ${reviewResult.review.overallScore}/10`);
            res.json({
                success: true,
                review: reviewResult.review,
                message: 'Compliance review test completed successfully'
            });
        } else {
            console.warn('⚠️ Compliance review test failed:', reviewResult.error);
            res.status(500).json({
                success: false,
                error: reviewResult.error,
                rawResponse: reviewResult.rawResponse
            });
        }

    } catch (error) {
        console.error('❌ Compliance review test error:', error.message);
        res.status(500).json({
            error: error.message || 'An unexpected error occurred during compliance test'
        });
    }
});

// Test Azure Agent connection
app.get('/api/test-agent', async (req, res) => {
    try {
        if (!azureAgentService) {
            return res.status(400).json({
                error: 'Azure Agent Service not configured. Please check your .env file.'
            });
        }

        console.log('🧪 Testing Azure Agent connection...');
        const testResult = await azureAgentService.testConnection();

        res.json({
            success: true,
            agent: testResult,
            message: 'Azure Agent connection test successful'
        });

    } catch (error) {
        console.error('❌ Azure Agent test failed:', error.message);
        res.status(500).json({
            error: error.message || 'Azure Agent connection test failed'
        });
    }
});

// Get deployed models from Azure AI Foundry
app.get('/api/deployed-models', async (req, res) => {
    try {
        if (!azureFoundryService) {
            return res.status(400).json({
                error: 'Azure Foundry Service not configured. Please check your .env file.'
            });
        }

        console.log('🔍 Fetching deployed models...');
        const result = await azureFoundryService.getDeployedModels();

        if (result.success) {
            res.json({
                success: true,
                models: result.deployments,
                count: result.deployments.length,
                nextLink: result.nextLink
            });
        } else {
            res.status(500).json({
                error: result.error || 'Failed to fetch deployed models'
            });
        }

    } catch (error) {
        console.error('❌ Failed to fetch deployed models:', error.message);
        res.status(500).json({
            error: error.message || 'Failed to fetch deployed models'
        });
    }
});

// Get specific deployment details
app.get('/api/deployed-models/:name', async (req, res) => {
    try {
        if (!azureFoundryService) {
            return res.status(400).json({
                error: 'Azure Foundry Service not configured. Please check your .env file.'
            });
        }

        const deploymentName = req.params.name;
        console.log(`🔍 Fetching deployment details for: ${deploymentName}`);
        
        const result = await azureFoundryService.getDeploymentDetails(deploymentName);

        if (result.success) {
            res.json({
                success: true,
                deployment: result.deployment
            });
        } else {
            res.status(500).json({
                error: result.error || 'Failed to fetch deployment details'
            });
        }

    } catch (error) {
        console.error(`❌ Failed to fetch deployment details for ${req.params.name}:`, error.message);
        res.status(500).json({
            error: error.message || 'Failed to fetch deployment details'
        });
    }
});

// Get repository information
app.get('/api/repo-info', async (req, res) => {
    try {
        const repoInfo = await githubService.getRepoInfo();
        const branches = await githubService.listBranches();

        res.json({
            repository: repoInfo,
            branches: branches.slice(0, 10), // Limit to 10 most recent branches
            totalBranches: branches.length
        });
    } catch (error) {
        res.status(500).json({
            error: error.message
        });
    }
});

// List recent branches
app.get('/api/branches', async (req, res) => {
    try {
        const branches = await githubService.listBranches();
        res.json(branches);
    } catch (error) {
        res.status(500).json({
            error: error.message
        });
    }
});

// Test endpoints for development
app.post('/api/test-agent', async (req, res) => {
    try {
        const { prompt } = req.body;
        const result = await azureAgentService.generateContent(
            prompt || 'Create a simple Hello World function',
            'javascript'
        );
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Debug endpoint to check configuration
app.get('/api/debug-config', (req, res) => {
    res.json({
        azureAgentEndpoint: process.env.AZURE_AGENT_ENDPOINT,
        azureAgentId: process.env.AZURE_AGENT_ID,
        azureAgentName: process.env.AZURE_AGENT_NAME,
        hasApiKey: !!process.env.AZURE_AGENT_API_KEY,
        apiKeyLength: process.env.AZURE_AGENT_API_KEY?.length || 0,
        githubOwner: process.env.GITHUB_OWNER,
        githubRepo: process.env.GITHUB_REPO,
        hasGithubToken: !!process.env.GITHUB_TOKEN
    });
});

// Simple test endpoint for direct API testing
app.post('/api/test-simple', async (req, res) => {
    try {
        console.log('Testing Azure AI Agent connection...');
        const testResult = await azureAgentService.testConnection();
        res.json(testResult);
    } catch (error) {
        console.error('Agent test failed:', error.message);
        res.status(500).json({ 
            error: error.message,
            details: error.stack
        });
    }
});

// Debug endpoint to explore Azure API structure
app.get('/api/debug-azure-api', async (req, res) => {
    const results = {};
    
    // Test various API paths to understand the structure
    const testPaths = [
        '/openai/models?api-version=2024-06-01',
        '/openai/models?api-version=2023-12-01-preview',
        '/models?api-version=2024-06-01',
        '/openai/engines?api-version=2024-06-01',
        '/engines?api-version=2024-06-01',
        '/openai?api-version=2024-06-01',
        '/openai/chat/completions?api-version=2024-06-01'
    ];
    
    for (const path of testPaths) {
        try {
            const fullUrl = `${process.env.AZURE_AGENT_ENDPOINT}${path}`;
            console.log(`Testing: ${fullUrl}`);
            
            const response = await axios.get(fullUrl, {
                headers: {
                    'api-key': process.env.AZURE_AGENT_API_KEY
                },
                timeout: 5000
            });
            
            results[path] = {
                status: response.status,
                dataStructure: typeof response.data,
                keys: Object.keys(response.data || {}),
                sample: typeof response.data === 'object' ? JSON.stringify(response.data).substring(0, 200) : response.data
            };
        } catch (error) {
            results[path] = {
                error: error.response?.status || 'Network Error',
                message: error.message
            };
        }
    }
    
    res.json({
        endpoint: process.env.AZURE_AGENT_ENDPOINT,
        results: results,
        timestamp: new Date().toISOString()
    });
});


// Create Pull Request endpoint
app.post('/api/create-pr', async (req, res) => {
    try {
        const { taskName, branchName } = req.body;

        if (!taskName || !branchName) {
            return res.status(400).json({
                error: 'Missing required fields: taskName, branchName'
            });
        }

        console.log(`🔀 Creating pull request for branch "${branchName}"`);

        // Create pull request using GitHub API
        const prResult = await githubService.createPullRequest(
            branchName,
            'main', // base branch
            `Add ${taskName} implementation`,
            `This pull request contains AI-generated code for the task: "${taskName}"\n\n` +
            `## Generated Content\n` +
            `- Branch: \`${branchName}\`\n` +
            `- Generated by: Developer Portal\n` +
            `- Task: ${taskName}\n\n` +
            `## Review Notes\n` +
            `Please review the generated code before merging. This implementation was created using AI and may require adjustments.\n\n` +
            `---\n` +
            `*Generated on ${new Date().toISOString()}*`
        );

        console.log('✅ Pull request created successfully!');

        res.json({
            success: true,
            prUrl: prResult.html_url,
            prNumber: prResult.number,
            branchName: branchName
        });

    } catch (error) {
        console.error('❌ Error creating pull request:', error.message);
        res.status(500).json({
            error: error.message || 'Failed to create pull request'
        });
    }
});

// Fetch GitHub Issues endpoint
app.get('/api/github-issues', async (req, res) => {
    try {
        const { state = 'open', labels = null } = req.query;
        
        console.log(`📋 Fetching GitHub issues (state: ${state})`);
        
        // Fetch issues from GitHub
        const issues = await githubService.getIssues(state, labels);
        
        // Convert issues to task format
        const tasks = githubService.convertIssuesToTasks(issues);
        
        res.json({
            success: true,
            issues: tasks,
            count: tasks.length,
            repository: `${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}`
        });

    } catch (error) {
        console.error('❌ Error fetching GitHub issues:', error.message);
        res.status(500).json({
            error: error.message || 'Failed to fetch GitHub issues'
        });
    }
});

// Error handling middleware
app.use((error, req, res, next) => {
    console.error('Unhandled error:', error);
    res.status(500).json({
        error: 'Internal server error',
        message: error.message
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        error: 'Endpoint not found'
    });
});

// Initialize services and start server
async function startServer() {
    await initializeServices();
    
    app.listen(PORT, () => {
        console.log(`
🚀 Developer Portal is running!

📍 URL: http://localhost:${PORT}
🔧 Environment: ${process.env.NODE_ENV || 'development'}
📁 Repository: ${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}
🤖 AI: GitHub Copilot CLI Integration

Ready to generate some code with GitHub Copilot! 🔥
        `);
    });
}

// Start the server
startServer().catch(error => {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n🛑 Shutting down Developer Portal...');
    process.exit(0);
});

module.exports = app;