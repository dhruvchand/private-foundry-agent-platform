const { DefaultAzureCredential } = require('@azure/identity');

class AzureFoundryService {
    constructor() {
        this.credential = new DefaultAzureCredential();
        // Handle case where AZURE_FOUNDRY_ENDPOINT might already include the project path
        const foundryEndpoint = process.env.AZURE_FOUNDRY_ENDPOINT || 'https://copilot-model.services.ai.azure.com/api/projects/copilot-proj';
        
        if (foundryEndpoint.includes('/api/projects/')) {
            // Endpoint already includes project path
            this.baseUrl = foundryEndpoint;
        } else {
            // Endpoint is just the base URL, need to add project path
            const projectName = process.env.AZURE_FOUNDRY_PROJECT || 'copilot-proj';
            this.baseUrl = `${foundryEndpoint}/api/projects/${projectName}`;
        }
        
        this.apiVersion = 'v1';
        console.log(`🏭 Azure Foundry Service base URL: ${this.baseUrl}`);
    }

    /**
     * Get access token for Azure AI Foundry
     */
    async getAccessToken() {
        try {
            const tokenResponse = await this.credential.getToken('https://ai.azure.com/.default');
            return tokenResponse.token;
        } catch (error) {
            console.error('❌ Failed to get Azure access token:', error.message);
            throw new Error(`Azure authentication failed: ${error.message}`);
        }
    }

    /**
     * Get all deployed models from Azure AI Foundry
     */
    async getDeployedModels() {
        try {
            console.log('🔍 Fetching deployed models from Azure AI Foundry...');
            
            const accessToken = await this.getAccessToken();
            const url = `${this.baseUrl}/deployments?api-version=${this.apiVersion}`;
            
            console.log(`📡 Making request to: ${url}`);
            
            const response = await fetch(url, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                const errorText = await response.text();
                console.error(`❌ Azure Foundry API error (${response.status}):`, errorText);
                throw new Error(`Azure Foundry API request failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            console.log(`✅ Retrieved ${data.value?.length || 0} deployed models`);
            
            return {
                success: true,
                deployments: data.value || [],
                nextLink: data.nextLink
            };
            
        } catch (error) {
            console.error('❌ Failed to get deployed models:', error.message);
            return {
                success: false,
                error: error.message,
                deployments: []
            };
        }
    }

    /**
     * Get specific deployment details by name
     */
    async getDeploymentDetails(deploymentName) {
        try {
            console.log(`🔍 Fetching deployment details for: ${deploymentName}`);
            
            const accessToken = await this.getAccessToken();
            const url = `${this.baseUrl}/deployments/${deploymentName}?api-version=${this.apiVersion}`;
            
            console.log(`📡 Making request to: ${url}`);
            
            const response = await fetch(url, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                const errorText = await response.text();
                console.error(`❌ Azure Foundry API error (${response.status}):`, errorText);
                throw new Error(`Azure Foundry API request failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            console.log(`✅ Retrieved deployment details for: ${deploymentName}`);
            
            return {
                success: true,
                deployment: data
            };
            
        } catch (error) {
            console.error(`❌ Failed to get deployment details for ${deploymentName}:`, error.message);
            return {
                success: false,
                error: error.message,
                deployment: null
            };
        }
    }

    /**
     * Test connection to Azure AI Foundry
     */
    async testConnection() {
        try {
            console.log('🧪 Testing Azure AI Foundry connection...');
            
            const result = await this.getDeployedModels();
            if (result.success) {
                console.log('✅ Azure AI Foundry connection test successful');
                return {
                    success: true,
                    message: 'Azure AI Foundry connection successful',
                    modelCount: result.deployments.length
                };
            } else {
                throw new Error(result.error);
            }
            
        } catch (error) {
            console.error('❌ Azure AI Foundry connection test failed:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }
}

module.exports = AzureFoundryService;