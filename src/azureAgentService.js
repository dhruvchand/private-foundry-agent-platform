const axios = require('axios');

// Try to import Azure AI Projects SDK (optional)
let AIProjectClient, DefaultAzureCredential;
try {
    const aiProjects = require('@azure/ai-projects');
    const identity = require('@azure/identity');
    AIProjectClient = aiProjects.AIProjectClient;
    DefaultAzureCredential = identity.DefaultAzureCredential;
} catch (error) {
    console.log('Azure AI Projects SDK not available, using direct API calls');
}

class AzureAgentService {
    constructor(endpoint, apiKey, agentId, agentName, foundryEndpoint = null) {
        this.endpoint = endpoint;
        this.foundryEndpoint = foundryEndpoint;
        this.apiKey = apiKey;
        this.agentId = agentId;
        this.agentName = agentName;
        
        // Initialize Azure AI Projects client if available and foundryEndpoint is provided
        if (AIProjectClient && DefaultAzureCredential && foundryEndpoint) {
            try {
                console.log(`🔧 Initializing Azure AI Projects SDK...`);
                console.log(`   Foundry endpoint: ${foundryEndpoint}`);
                console.log(`   Agent ID: ${agentId}`);
                console.log(`   Using DefaultAzureCredential for authentication`);
                
                this.projectClient = new AIProjectClient(foundryEndpoint, new DefaultAzureCredential());
                console.log(`🏭 Azure AI Projects SDK initialized successfully`);
                this.useSDK = true;
            } catch (error) {
                console.log(`⚠️ Failed to initialize Azure AI Projects SDK: ${error.message}`);
                console.log(`   This might be due to Azure authentication issues`);
                console.log(`   Make sure you're logged in with: az login`);
                this.projectClient = null;
                this.useSDK = false;
            }
        } else {
            console.log(`🚫 Azure AI Projects SDK not available:`);
            console.log(`   AIProjectClient: ${!!AIProjectClient}`);
            console.log(`   DefaultAzureCredential: ${!!DefaultAzureCredential}`);
            console.log(`   foundryEndpoint: ${foundryEndpoint}`);
            this.projectClient = null;
            this.useSDK = false;
        }
        
        // Fallback to direct API calls
        this.client = axios.create({
            headers: {
                'Content-Type': 'application/json',
                'api-key': apiKey
            },
            timeout: 180000 // 3 minutes timeout for agent operations
        });

        this.foundryClient = foundryEndpoint ? axios.create({
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            timeout: 180000
        }) : null;

        console.log(`🤖 Azure AI Agent Service initialized: "${agentName}" (${agentId})`);
        console.log(`📡 Using ${this.useSDK ? 'Azure AI Projects SDK' : 'Direct API calls'}`);
        if (foundryEndpoint) {
            console.log(`🏭 Azure AI Foundry endpoint available: ${foundryEndpoint}`);
        }
        
        // Initialize endpoint detection state
        this.detectedEndpoint = null;
    }

    /**
     * Detect which endpoint has the agent (Azure OpenAI or Azure AI Foundry)
     */
    async detectAgentEndpoint() {
        if (this.detectedEndpoint) {
            return this.detectedEndpoint;
        }

        console.log(`🔍 Detecting agent endpoint for: ${this.agentId}`);

        // Try Azure OpenAI first
        const azureOpenAIUrl = `${this.endpoint}/openai/assistants/${this.agentId}?api-version=2024-05-01-preview`;
        console.log(`🎯 Trying Azure OpenAI:`);
        console.log(`   URL: ${azureOpenAIUrl}`);
        console.log(`   Headers: ${JSON.stringify(this.client.defaults.headers, null, 2)}`);
        
        try {
            const response = await this.client.get(azureOpenAIUrl);
            this.detectedEndpoint = 'azure-openai';
            console.log(`✅ Agent found on Azure OpenAI endpoint`);
            console.log(`   Response status: ${response.status}`);
            console.log(`   Agent data: ${JSON.stringify(response.data, null, 2)}`);
            return this.detectedEndpoint;
        } catch (error) {
            console.log(`⚠️ Agent not found on Azure OpenAI endpoint`);
            console.log(`   Error status: ${error.response?.status}`);
            console.log(`   Error data: ${JSON.stringify(error.response?.data, null, 2)}`);
            console.log(`   Error message: ${error.message}`);
        }

        // Try Azure AI Foundry if available
        if (this.foundryClient && this.foundryEndpoint) {
            const foundryUrl = `${this.foundryEndpoint}/assistants/${this.agentId}`;
            console.log(`🎯 Trying Azure AI Foundry:`);
            console.log(`   URL: ${foundryUrl}`);
            console.log(`   Headers: ${JSON.stringify(this.foundryClient.defaults.headers, null, 2)}`);
            
            try {
                const response = await this.foundryClient.get(foundryUrl);
                this.detectedEndpoint = 'foundry';
                console.log(`✅ Agent found on Azure AI Foundry endpoint`);
                console.log(`   Response status: ${response.status}`);
                console.log(`   Agent data: ${JSON.stringify(response.data, null, 2)}`);
                return this.detectedEndpoint;
            } catch (error) {
                console.log(`⚠️ Agent not found on Azure AI Foundry endpoint`);
                console.log(`   Error status: ${error.response?.status}`);
                console.log(`   Error data: ${JSON.stringify(error.response?.data, null, 2)}`);
                console.log(`   Error message: ${error.message}`);
            }
        } else {
            console.log(`🚫 Azure AI Foundry not configured (foundryClient: ${!!this.foundryClient}, foundryEndpoint: ${this.foundryEndpoint})`);
        }

        throw new Error(`Agent ${this.agentId} not found on any available endpoint`);
    }

    /**
     * Generate content using Azure AI Agent Service
     */
    async generateContent(taskDescription) {
        try {
            // Try Azure AI Projects SDK first if available
            if (this.useSDK && this.projectClient) {
                console.log(`🤖 Using Azure AI Projects SDK for agent "${this.agentName}"`);
                return await this.generateContentWithSDK(taskDescription);
            }
            
            // Fallback to direct API calls
            console.log(`🤖 Using direct API calls for agent "${this.agentName}"`);
            return await this.generateContentWithAPI(taskDescription);

        } catch (error) {
            console.error(`❌ Azure AI Agent Error:`, {
                message: error.message,
                agentId: this.agentId,
                method: this.useSDK ? 'SDK' : 'API'
            });
            
            if (error.response?.data) {
                console.error('API Response Error:', error.response.data);
            }
            
            throw error;
        }
    }

    /**
     * Generate content using Azure AI Projects SDK (recommended approach)
     */
    async generateContentWithSDK(taskDescription) {
        const prompt = this.buildPrompt(taskDescription);
        
        console.log(`🔍 Getting agent ${this.agentId} via SDK...`);
        const agent = await this.projectClient.agents.getAgent(this.agentId);
        console.log(`✅ Retrieved agent: ${agent.name}`);

        console.log(`📝 Creating thread via SDK...`);
        const thread = await this.projectClient.agents.threads.create();
        console.log(`✅ Created thread: ${thread.id}`);

        console.log(`💬 Creating message via SDK...`);
        console.log(`📤 Message content: "${prompt}"`);
        const message = await this.projectClient.agents.messages.create(thread.id, "user", prompt);
        console.log(`✅ Created message: ${message.id}`);

        console.log(`🚀 Creating run via SDK...`);
        let run = await this.projectClient.agents.runs.create(thread.id, agent.id);
        console.log(`✅ Created run: ${run.id}`);

        // Poll until the run reaches a terminal status
        console.log(`⏳ Waiting for run completion...`);
        while (run.status === "queued" || run.status === "in_progress") {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            run = await this.projectClient.agents.runs.get(thread.id, run.id);
            console.log(`🔄 Run status: ${run.status}`);
        }

        if (run.status === "failed") {
            throw new Error(`Run failed: ${run.lastError?.message || 'Unknown error'}`);
        }

        console.log(`✅ Run completed with status: ${run.status}`);

        // Retrieve messages
        const messages = await this.projectClient.agents.messages.list(thread.id, { order: "desc" });
        
        // Find the assistant's response
        let assistantContent = null;
        for await (const m of messages) {
            if (m.role === 'assistant') {
                const content = m.content.find((c) => c.type === "text" && "text" in c);
                if (content) {
                    assistantContent = content.text.value;
                    break;
                }
            }
        }

        if (!assistantContent) {
            throw new Error('No content generated by the AI agent');
        }

        console.log(`✅ Content generated successfully (${assistantContent.length} characters)`);
        
        return {
            content: assistantContent,
            threadId: thread.id,
            runId: run.id,
            agentName: this.agentName,
            timestamp: new Date().toISOString(),
            method: 'SDK'
        };
    }

    /**
     * Generate content using direct API calls (fallback approach)
     */
    async generateContentWithAPI(taskDescription) {
        // First detect which endpoint has the agent
        await this.detectAgentEndpoint();
        
        const prompt = this.buildPrompt(taskDescription);
        
        console.log(`🤖 Starting conversation with agent "${this.agentName}"`);
        
        // Step 1: Create a thread
        const thread = await this.createThread();
        
        // Step 2: Add message to thread
        await this.addMessage(thread.id, prompt);
        
        // Step 3: Create and run the assistant
        const run = await this.createRun(thread.id);
        
        // Step 4: Wait for completion and get response
        const response = await this.waitForRunCompletion(thread.id, run.id);
        
        // Step 5: Get the assistant's messages
        const messages = await this.getMessages(thread.id);
        const assistantMessage = messages.data.find(msg => msg.role === 'assistant');
        
        if (!assistantMessage || !assistantMessage.content || assistantMessage.content.length === 0) {
            throw new Error('No content generated by the AI agent');
        }

        const generatedContent = assistantMessage.content[0].text.value;
        
        console.log(`✅ Content generated successfully (${generatedContent.length} characters)`);
        
        return {
            content: generatedContent,
            threadId: thread.id,
            runId: run.id,
            agentName: this.agentName,
            timestamp: new Date().toISOString(),
            method: 'API'
        };
    }

    /**
     * Create a new conversation thread
     */
    async createThread() {
        const metadata = {
            purpose: 'code_generation',
            created_by: 'developer_portal'
        };

        if (this.detectedEndpoint === 'foundry' && this.foundryClient) {
            const response = await this.foundryClient.post(`${this.foundryEndpoint}/threads`, { metadata });
            console.log(`📝 Created thread: ${response.data.id} (Azure AI Foundry)`);
            return response.data;
        } else {
            const response = await this.client.post(`${this.endpoint}/openai/threads?api-version=2024-05-01-preview`, { metadata });
            console.log(`📝 Created thread: ${response.data.id} (Azure OpenAI)`);
            return response.data;
        }
    }

    /**
     * Add a message to the thread
     */
    async addMessage(threadId, content) {
        const messageData = {
            role: 'user',
            content: content
        };

        if (this.detectedEndpoint === 'foundry' && this.foundryClient) {
            const url = `${this.foundryEndpoint}/threads/${threadId}/messages`;
            console.log(`💬 Adding message to thread ${threadId} (Azure AI Foundry)`);
            console.log(`   URL: ${url}`);
            console.log(`   Headers: ${JSON.stringify(this.foundryClient.defaults.headers, null, 2)}`);
            console.log(`   Message data: ${JSON.stringify(messageData, null, 2)}`);
            
            const response = await this.foundryClient.post(url, messageData);
            console.log(`✅ Message added successfully`);
            return response.data;
        } else {
            const url = `${this.endpoint}/openai/threads/${threadId}/messages?api-version=2024-05-01-preview`;
            console.log(`💬 Adding message to thread ${threadId} (Azure OpenAI)`);
            console.log(`   URL: ${url}`);
            console.log(`   Headers: ${JSON.stringify(this.client.defaults.headers, null, 2)}`);
            console.log(`   Message data: ${JSON.stringify(messageData, null, 2)}`);
            console.log(`📤 Message content: "${content}"`);
            
            const response = await this.client.post(url, messageData);
            console.log(`✅ Message added successfully`);
            return response.data;
        }
    }

    /**
     * Create and start a run with the agent
     */
    async createRun(threadId) {
        const runData = {
            assistant_id: this.agentId,
            // Don't override the agent's built-in system prompt
            metadata: {
                source: 'developer_portal'
            }
        };

        if (this.detectedEndpoint === 'foundry' && this.foundryClient) {
            const response = await this.foundryClient.post(`${this.foundryEndpoint}/threads/${threadId}/runs`, runData);
            console.log(`🚀 Started run: ${response.data.id} with agent ${this.agentId} (Azure AI Foundry)`);
            return response.data;
        } else {
            const response = await this.client.post(`${this.endpoint}/openai/threads/${threadId}/runs?api-version=2024-05-01-preview`, runData);
            console.log(`🚀 Started run: ${response.data.id} with agent ${this.agentId} (Azure OpenAI)`);
            return response.data;
        }
    }

    /**
     * Wait for run completion and handle any required actions
     */
    async waitForRunCompletion(threadId, runId, maxAttempts = 60) {
        let attempts = 0;
        
        while (attempts < maxAttempts) {
            let response;
            if (this.detectedEndpoint === 'foundry' && this.foundryClient) {
                response = await this.foundryClient.get(`${this.foundryEndpoint}/threads/${threadId}/runs/${runId}`);
            } else {
                response = await this.client.get(`${this.endpoint}/openai/threads/${threadId}/runs/${runId}?api-version=2024-05-01-preview`);
            }
            
            const run = response.data;
            console.log(`🔄 Run status: ${run.status} (attempt ${attempts + 1})`);
            
            switch (run.status) {
                case 'completed':
                    console.log(`✅ Run completed successfully`);
                    return run;
                    
                case 'failed':
                case 'cancelled':
                case 'expired':
                    throw new Error(`Run ${run.status}: ${run.last_error?.message || 'Unknown error'}`);
                    
                case 'requires_action':
                    // Handle tool calls if needed (for future enhancements)
                    console.log(`⚠️ Run requires action: ${JSON.stringify(run.required_action)}`);
                    break;
                    
                case 'queued':
                case 'in_progress':
                case 'cancelling':
                    // Continue waiting
                    break;
                    
                default:
                    console.log(`❓ Unknown run status: ${run.status}`);
            }
            
            attempts++;
            await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds
        }
        
        throw new Error('Run timed out waiting for completion');
    }

    /**
     * Get messages from the thread
     */
    async getMessages(threadId) {
        if (this.detectedEndpoint === 'foundry' && this.foundryClient) {
            const response = await this.foundryClient.get(`${this.foundryEndpoint}/threads/${threadId}/messages?order=desc&limit=10`);
            return response.data;
        } else {
            const response = await this.client.get(`${this.endpoint}/openai/threads/${threadId}/messages?api-version=2024-05-01-preview&order=desc&limit=10`);
            return response.data;
        }
    }

    /**
     * Build the prompt for content generation
     */
    buildPrompt(taskDescription) {
        const promptTemplate = `${taskDescription}`;

        console.log(`📝 Built prompt for agent:`, JSON.stringify(promptTemplate, null, 2));
        return promptTemplate.trim();
    }

    /**
     * Test the agent connection and capabilities
     */
    async testConnection() {
        try {
            console.log(`🧪 Testing connection to agent "${this.agentName}" (${this.agentId})`);
            
            // Try Azure AI Projects SDK first if available
            if (this.useSDK && this.projectClient) {
                console.log(`🧪 Testing with Azure AI Projects SDK...`);
                console.log(`   Agent ID: ${this.agentId}`);
                console.log(`   Foundry endpoint: ${this.foundryEndpoint}`);
                
                try {
                    const agent = await this.projectClient.agents.getAgent(this.agentId);
                    console.log(`✅ Agent found via SDK: ${agent.name}`);
                    
                    // Quick test - just getting the agent is sufficient for connection test
                    return {
                        success: true,
                        response: `Connected to agent: ${agent.name}`,
                        method: 'SDK',
                        agentInfo: {
                            name: agent.name,
                            model: agent.model,
                            description: agent.description
                        }
                    };
                } catch (sdkError) {
                    console.error(`❌ SDK test failed: ${sdkError.message}`);
                    console.log(`   This might be an authentication issue`);
                    console.log(`   Make sure you're logged in with: az login`);
                    throw new Error(`Azure AI Projects SDK failed: ${sdkError.message}. Please ensure you're authenticated with 'az login'.`);
                }
            }
            
            // Fallback to API test
            console.log(`🧪 Testing with direct API calls...`);
            
            // Detect which endpoint has the agent
            await this.detectAgentEndpoint();
            
            // Create a simple test thread
            const thread = await this.createThread();
            
            // Add a simple test message
            await this.addMessage(thread.id, "Say hello and confirm you're working correctly.");
            
            // Create and run
            const run = await this.createRun(thread.id);
            
            // Wait for completion
            await this.waitForRunCompletion(thread.id, run.id);
            
            // Get response
            const messages = await this.getMessages(thread.id);
            const assistantMessage = messages.data.find(msg => msg.role === 'assistant');
            
            if (assistantMessage && assistantMessage.content && assistantMessage.content.length > 0) {
                console.log(`✅ Agent test successful! Response: ${assistantMessage.content[0].text.value.substring(0, 100)}...`);
                return {
                    success: true,
                    response: assistantMessage.content[0].text.value,
                    method: 'API',
                    endpoint: this.detectedEndpoint
                };
            } else {
                throw new Error('No response received from agent');
            }
            
        } catch (error) {
            console.error(`❌ Agent test failed:`, error.message);
            throw error;
        }
    }

    /**
     * Get agent information
     */
    async getAgentInfo() {
        try {
            await this.detectAgentEndpoint();
            
            let response;
            if (this.detectedEndpoint === 'foundry' && this.foundryClient) {
                response = await this.foundryClient.get(`${this.foundryEndpoint}/assistants/${this.agentId}`);
            } else {
                response = await this.client.get(`${this.endpoint}/openai/assistants/${this.agentId}?api-version=2024-05-01-preview`);
            }
            
            const agent = response.data;
            
            return {
                id: agent.id,
                name: agent.name || this.agentName,
                description: agent.description || '',
                model: agent.model,
                instructions: agent.instructions || '',
                tools: agent.tools || [],
                created_at: agent.created_at,
                metadata: agent.metadata || {},
                endpoint: this.detectedEndpoint
            };
            
        } catch (error) {
            console.error('❌ Error fetching agent info:', error.message);
            throw new Error(`Failed to get agent information: ${error.message}`);
        }
    }

    /**
     * Get compliance review from Azure Agent
     */
    async getComplianceReview(changedFiles) {
        try {
            console.log('🔍 Requesting compliance review from Azure Agent...');
            
            const compliancePrompt = `You are a senior software architect and compliance expert. Review the following code changes and provide compliance suggestions.

CHANGED FILES:
${changedFiles}

Please analyze the code for:
1. Security vulnerabilities
2. Performance issues
3. Code quality and best practices
4. Documentation completeness
5. Error handling
6. Testing considerations

Respond in JSON format with this structure:
{
  "overallScore": "number between 1-10",
  "summary": "brief overall assessment",
  "suggestions": [
    {
      "category": "Security|Performance|Quality|Documentation|Testing|Other",
      "severity": "High|Medium|Low",
      "title": "Short title",
      "description": "Detailed description",
      "recommendation": "Specific action to take",
      "fileName": "affected file name if applicable"
    }
  ]
}

Be constructive and specific in your recommendations.`;

            // Use the generateContent method to interact with the agent
            const response = await this.generateContent(compliancePrompt);
            
            if (response && response.content) {
                console.log('📋 Raw compliance response:', response.content);
                
                try {
                    // Try to parse as JSON
                    const jsonMatch = response.content.match(/\{[\s\S]*\}/);
                    if (jsonMatch) {
                        const complianceData = JSON.parse(jsonMatch[0]);
                        console.log('✅ Successfully parsed compliance review');
                        return {
                            success: true,
                            review: complianceData,
                            rawResponse: response.content
                        };
                    } else {
                        throw new Error('No JSON found in response');
                    }
                } catch (parseError) {
                    console.warn('⚠️ Failed to parse JSON response:', parseError.message);
                    return {
                        success: false,
                        error: 'Failed to parse compliance review response',
                        rawResponse: response.content
                    };
                }
            } else {
                throw new Error('Failed to get response from agent');
            }
            
        } catch (error) {
            console.error('❌ Compliance review failed:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }
}

module.exports = AzureAgentService;