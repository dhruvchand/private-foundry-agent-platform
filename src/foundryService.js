const axios = require('axios');

class FoundryService {
    constructor(endpoint, apiKey, modelName) {
        this.endpoint = endpoint;
        this.apiKey = apiKey;
        this.modelName = modelName;
        
        // Build the full API URL for Azure OpenAI
        this.apiUrl = `${endpoint}/openai/deployments/${modelName}/chat/completions?api-version=2024-08-01-preview`;
        
        this.client = axios.create({
            headers: {
                'Content-Type': 'application/json',
                'api-key': apiKey
            },
            timeout: 120000 // 2 minutes timeout
        });
    }

    /**
     * Generate content using Azure Foundry model
     */
    async generateContent(taskDescription, fileType) {
        try {
            const prompt = this.buildPrompt(taskDescription, fileType);
            
            const requestBody = {
                messages: [
                    {
                        role: 'system',
                        content: 'You are a helpful coding assistant that generates high-quality, production-ready code based on user requirements.'
                    },
                    {
                        role: 'user',
                        content: prompt
                    }
                ],
                max_tokens: 2000,
                temperature: 0.3,
                top_p: 1.0,
                frequency_penalty: 0,
                presence_penalty: 0
            };

            console.log('Making request to:', this.apiUrl);
            console.log('Request body:', JSON.stringify(requestBody, null, 2));
            
            const response = await this.client.post(this.apiUrl, requestBody);

            console.log('Response status:', response.status);
            console.log('Full response data:', JSON.stringify(response.data, null, 2));

            if (!response.data) {
                throw new Error('No response data from Azure OpenAI API');
            }

            if (!response.data.choices || response.data.choices.length === 0) {
                throw new Error(`Invalid response format from Azure OpenAI API. Response: ${JSON.stringify(response.data)}`);
            }

            const choice = response.data.choices[0];
            console.log('First choice:', JSON.stringify(choice, null, 2));

            let generatedContent = choice?.message?.content;
            
            // Check for content filtering
            if (choice?.finish_reason === 'content_filter') {
                const filterResults = choice?.content_filter_results;
                let filterReason = 'Content was filtered by Azure OpenAI safety filters.';
                
                if (filterResults?.protected_material_text?.filtered) {
                    filterReason = 'Content was filtered due to protected/copyrighted material. Try a different task that doesn\'t involve copyrighted content.';
                } else if (filterResults?.hate?.filtered) {
                    filterReason = 'Content was filtered due to hate speech detection.';
                } else if (filterResults?.violence?.filtered) {
                    filterReason = 'Content was filtered due to violence detection.';
                } else if (filterResults?.sexual?.filtered) {
                    filterReason = 'Content was filtered due to sexual content detection.';
                } else if (filterResults?.self_harm?.filtered) {
                    filterReason = 'Content was filtered due to self-harm content detection.';
                }
                
                throw new Error(filterReason);
            }
            
            // Try alternative response formats
            if (!generatedContent) {
                generatedContent = choice?.text; // Some APIs use 'text' instead of 'message.content'
            }
            
            if (!generatedContent) {
                console.log('Available choice properties:', Object.keys(choice || {}));
                throw new Error(`No content generated. Finish reason: ${choice?.finish_reason}. Choice structure: ${JSON.stringify(choice)}`);
            }

            return this.parseGeneratedContent(generatedContent, fileType, taskDescription);

        } catch (error) {
            console.error('Foundry API Error Details:');
            console.error('- Status:', error.response?.status);
            console.error('- Status Text:', error.response?.statusText);
            console.error('- Response Data:', JSON.stringify(error.response?.data, null, 2));
            console.error('- Request URL:', this.apiUrl);
            console.error('- Error Message:', error.message);
            
            if (error.response?.status === 404) {
                throw new Error('Azure OpenAI deployment not found. Check your FOUNDRY_ENDPOINT and FOUNDRY_MODEL_NAME configuration.');
            } else if (error.response?.status === 401) {
                throw new Error('Authentication failed. Check your FOUNDRY_API_KEY configuration.');
            } else if (error.response?.status === 429) {
                throw new Error('Rate limit exceeded. Please try again later.');
            }
            
            throw new Error(`Failed to generate content: ${error.response?.data?.error?.message || error.message}`);
        }
    }

    /**
     * Build the prompt for content generation
     */
    buildPrompt(taskDescription, fileType) {
        const prompts = {
            javascript: `Generate a JavaScript implementation for the following task: "${taskDescription}"

Please provide:
1. A main implementation file
2. Any necessary utility functions
3. Basic documentation/comments
4. Include proper error handling

Focus on clean, readable, and maintainable code. Use modern JavaScript features where appropriate.`,

            python: `Generate a Python implementation for the following task: "${taskDescription}"

Please provide:
1. A main Python module/script
2. Any necessary helper functions
3. Proper docstrings and type hints where appropriate
4. Include error handling and validation

Follow Python best practices and PEP 8 style guidelines.`,

            html: `Generate an HTML structure for the following task: "${taskDescription}"

Please provide:
1. A complete HTML document
2. Semantic HTML5 elements
3. Basic CSS styling (embedded or inline)
4. Any necessary JavaScript for interactivity

Focus on accessibility and modern web standards.`,

            css: `Generate CSS styling for the following task: "${taskDescription}"

Please provide:
1. Well-organized CSS with proper selectors
2. Responsive design considerations
3. Modern CSS features (flexbox, grid, etc.)
4. Comments explaining the styling approach

Focus on clean, maintainable CSS architecture.`,

            markdown: `Generate markdown documentation for the following task: "${taskDescription}"

Please provide:
1. A well-structured markdown document
2. Appropriate headings and sections
3. Code examples if relevant
4. Links and references where helpful

Focus on clear, comprehensive documentation.`,

            json: `Generate a JSON structure/configuration for the following task: "${taskDescription}"

Please provide:
1. A well-formatted JSON structure
2. Appropriate data types and nesting
3. Comments (if using JSON5 or explaining structure)
4. Example values where relevant

Focus on logical data organization.`,

            other: `Generate code/content for the following task: "${taskDescription}"

Please provide appropriate implementation based on the task requirements. Include:
1. Main implementation
2. Documentation/comments
3. Error handling where applicable
4. Best practices for the chosen technology

Focus on quality and maintainability.`
        };

        return prompts[fileType] || prompts.other;
    }

    /**
     * Parse the generated content and create file structures
     */
    parseGeneratedContent(content, fileType, taskDescription) {
        const files = [];
        
        // Extract code blocks from the response
        const codeBlockRegex = /```(?:(\w+)\n)?([\s\S]*?)```/g;
        let match;
        let fileIndex = 1;

        while ((match = codeBlockRegex.exec(content)) !== null) {
            const [, language, code] = match;
            const actualLanguage = language || fileType;
            
            const fileName = this.generateFileName(actualLanguage, taskDescription, fileIndex);
            
            files.push({
                path: fileName,
                content: code.trim(),
                language: actualLanguage
            });
            
            fileIndex++;
        }

        // If no code blocks found, treat entire content as a single file
        if (files.length === 0) {
            const fileName = this.generateFileName(fileType, taskDescription, 1);
            files.push({
                path: fileName,
                content: content.trim(),
                language: fileType
            });
        }

        // Always include a README with context
        const readmeContent = this.generateReadme(taskDescription, files);
        files.push({
            path: 'README.md',
            content: readmeContent,
            language: 'markdown'
        });

        return files;
    }

    /**
     * Generate appropriate file name based on type and content
     */
    generateFileName(language, taskDescription, index) {
        const baseName = taskDescription
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, '')
            .replace(/\s+/g, '_')
            .substring(0, 30);

        const extensions = {
            javascript: '.js',
            python: '.py',
            html: '.html',
            css: '.css',
            json: '.json',
            markdown: '.md',
            typescript: '.ts',
            java: '.java',
            cpp: '.cpp',
            c: '.c',
            php: '.php',
            ruby: '.rb',
            go: '.go',
            rust: '.rs',
            sql: '.sql',
            yaml: '.yml',
            xml: '.xml'
        };

        const extension = extensions[language] || '.txt';
        
        if (index === 1 && language !== 'markdown') {
            return `${baseName}${extension}`;
        }
        
        return `${baseName}_${index}${extension}`;
    }

    /**
     * Generate README content
     */
    generateReadme(taskDescription, files) {
        const fileList = files
            .filter(f => f.path !== 'README.md')
            .map(f => `- \`${f.path}\` - ${f.language} implementation`)
            .join('\n');

        return `# ${taskDescription}

## Description
This branch contains AI-generated implementation for: "${taskDescription}"

## Generated Files
${fileList}

## Usage
The files in this branch were automatically generated using Azure Foundry AI.
Please review the code before using it in production.

## Generated on
${new Date().toISOString()}

---
*Generated by Developer Portal*`;
    }

    /**
     * Get compliance review from Azure Foundry Agent
     */
    async getComplianceReview(changedFiles) {
        try {
            console.log('🔍 Requesting compliance review from Azure Foundry Agent...');
            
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

            const requestBody = {
                messages: [
                    {
                        role: 'system',
                        content: 'You are asst_UKIkUlSg1u5C3wmVSAuzK1Qd, a senior software architect and compliance expert. Always respond in valid JSON format as requested.'
                    },
                    {
                        role: 'user',
                        content: compliancePrompt
                    }
                ],
                max_tokens: 3000,
                temperature: 0.2, // Lower temperature for more consistent JSON output
                top_p: 1.0,
                frequency_penalty: 0,
                presence_penalty: 0
            };

            console.log('Making compliance review request to:', this.apiUrl);
            
            const response = await this.client.post(this.apiUrl, requestBody);
            
            if (response.data && response.data.choices && response.data.choices[0]) {
                const content = response.data.choices[0].message.content.trim();
                console.log('📋 Raw compliance response:', content);
                
                try {
                    // Try to parse as JSON
                    const jsonMatch = content.match(/\{[\s\S]*\}/);
                    if (jsonMatch) {
                        const complianceData = JSON.parse(jsonMatch[0]);
                        console.log('✅ Successfully parsed compliance review');
                        return {
                            success: true,
                            review: complianceData,
                            rawResponse: content
                        };
                    } else {
                        throw new Error('No JSON found in response');
                    }
                } catch (parseError) {
                    console.warn('⚠️ Failed to parse JSON response:', parseError.message);
                    return {
                        success: false,
                        error: 'Failed to parse compliance review response',
                        rawResponse: content
                    };
                }
            } else {
                throw new Error('Invalid response format from Azure Foundry');
            }
            
        } catch (error) {
            console.error('❌ Compliance review failed:', error.message);
            return {
                success: false,
                error: error.response?.data?.error?.message || error.message
            };
        }
    }

    /**
     * Test connection to Foundry API
     */
    async testConnection() {
        try {
            // Try a simple completion to test the connection
            const response = await this.client.post(this.apiUrl, {
                messages: [
                    {
                        role: 'user',
                        content: 'Hello'
                    }
                ],
                max_tokens: 10
            });

            return {
                success: true,
                model: this.modelName,
                message: 'Connection successful'
            };
        } catch (error) {
            return {
                success: false,
                error: error.response?.data?.error?.message || error.message
            };
        }
    }
}

module.exports = FoundryService;