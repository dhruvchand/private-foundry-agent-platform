// Global state management
class TaskManager {
    constructor() {
        this.tasks = new Map();
        this.currentTask = null;
        this.init();
    }

    init() {
        this.loadTasks();
        this.bindEvents();
        this.renderTaskList();
        this.showWelcomeState();
        this.loadAIResources();
        this.loadDeployedModels();
    }

    bindEvents() {
        // Task form submission
        document.getElementById('taskForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleTaskSubmission();
        });

        // New task button
        document.getElementById('addTaskBtn').addEventListener('click', () => {
            this.showNewTaskModal();
        });

        // Refresh resources button
        document.getElementById('refreshResourcesBtn').addEventListener('click', () => {
            this.loadAIResources();
        });

        // Test agent button
        document.getElementById('testAgentBtn').addEventListener('click', () => {
            this.testAgent();
        });

        // Test compliance button
        document.getElementById('testComplianceBtn').addEventListener('click', () => {
            this.testCompliance();
        });

        // Model selector change
        document.getElementById('modelSelector').addEventListener('change', (e) => {
            this.handleModelSelection(e.target.value);
        });

        // Debug API button


        // Pipeline execution
        document.getElementById('executeStep1')?.addEventListener('click', () => {
            this.executeStep1();
        });

        // Action buttons
        document.getElementById('openCodespaceBtn')?.addEventListener('click', (e) => {
            console.log('🖱️ Codespace button clicked');
            e.preventDefault();
            this.openCodespace();
        });

        document.getElementById('createPRBtn')?.addEventListener('click', (e) => {
            console.log('🖱️ Create PR button clicked');
            e.preventDefault();
            this.createPullRequest();
        });
    }

    // Task Management
    handleTaskSubmission() {
        const taskName = document.getElementById('taskNameInput').value.trim();
        const taskDesc = document.getElementById('taskDescInput').value.trim();
        const taskPrompt = document.getElementById('taskPromptInput').value.trim();

        if (!taskName) {
            this.showError('Task name is required');
            return;
        }

        // Validate task name format
        const taskNameRegex = /^[a-z0-9-]+$/;
        if (!taskNameRegex.test(taskName)) {
            this.showError('Task name should only contain lowercase letters, numbers, and hyphens');
            return;
        }

        if (this.tasks.has(taskName)) {
            this.showError('Task with this name already exists');
            return;
        }

        // Create new task
        const task = {
            id: taskName,
            name: taskName,
            description: taskDesc,
            prompt: taskPrompt || taskName, // Use prompt if provided, otherwise use task name
            status: 'pending',
            createdAt: new Date().toISOString(),
            steps: {
                prompt: { status: 'pending', data: null },
                generation: { status: 'pending', data: null },
                action: { status: 'pending', data: null }
            }
        };

        this.tasks.set(taskName, task);
        this.saveTasks();
        this.renderTaskList();
        this.selectTask(taskName);
        this.closeTaskModal();
    }

    selectTask(taskId) {
        this.currentTask = taskId;
        this.renderTaskList();
        this.showPipelineView();
        this.updatePipelineView();
    }

    deleteTask(taskId) {
        if (confirm(`Are you sure you want to delete task "${taskId}"?`)) {
            this.tasks.delete(taskId);
            this.saveTasks();
            this.renderTaskList();
            
            if (this.currentTask === taskId) {
                this.currentTask = null;
                this.showWelcomeState();
            }
        }
    }

    addTaskFromIssue(issue) {
        const task = {
            id: issue.id,
            name: issue.name,
            description: `GitHub Issue #${issue.githubIssue.number}: ${issue.title}`,
            branchName: issue.branchName,
            prompt: issue.prompt,
            title: issue.title,
            githubIssue: issue.githubIssue,
            status: 'pending',
            createdAt: new Date().toISOString(),
            steps: {
                prompt: { status: 'completed', data: { branchName: issue.branchName, prompt: issue.prompt } },
                generation: { status: 'pending', data: null },
                action: { status: 'pending', data: null }
            }
        };

        this.tasks.set(issue.id, task);
        console.log(`📋 Added task from GitHub issue #${issue.githubIssue.number}: ${issue.title}`);
    }

    // Pipeline Execution
    async executeStep1() {
        const task = this.tasks.get(this.currentTask);
        if (!task) return;

        const branchName = document.getElementById('branchName').value.trim();

        if (!branchName) {
            this.showError('Please enter a branch name');
            return;
        }

        // Validate branch name format
        const branchNameRegex = /^[a-z0-9-]+$/;
        if (!branchNameRegex.test(branchName)) {
            this.showError('Branch name must contain only lowercase letters, numbers, and hyphens');
            return;
        }

        // Use branch name as the task ID
        this.currentTask = branchName;
        
        // Create or get the task
        if (!this.tasks.has(branchName)) {
            // Create a simple task for manual execution
            const task = {
                id: branchName,
                name: branchName,
                description: `Manual task: ${branchName}`,
                prompt: branchName,
                status: 'pending',
                createdAt: new Date().toISOString(),
                steps: {
                    prompt: { status: 'pending', data: null },
                    generation: { status: 'pending', data: null },
                    action: { status: 'pending', data: null }
                }
            };
            this.tasks.set(branchName, task);
            this.saveTasks();
            this.renderTaskList();
        }
        
        // Get the existing task
        
        // Update task step
        task.steps.prompt.status = 'completed';
        task.steps.prompt.data = { branchName };
        task.steps.generation.status = 'running';

        this.updateTaskStep('step1Status', 'completed');
        this.updateTaskStep('step2Status', 'running');
        this.showGenerationProgress();

        try {
            // For GitHub issue tasks, use the stored prompt; for manual tasks, use branchName
            const requestBody = {
                branchName: branchName
            };
            
            // If this task has a specific prompt (from GitHub issue), include it
            if (task.prompt && task.prompt !== branchName) {
                requestBody.prompt = task.prompt;
            }
            
            const response = await fetch('/api/create-task', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(requestBody)
            });

            const result = await response.json();

            if (response.ok) {
                // Update task with results
                task.steps.generation.status = 'completed';
                task.steps.generation.data = result;
                
                // Add compliance step to task structure if not exists
                if (!task.steps.compliance) {
                    task.steps.compliance = { status: 'pending', data: null };
                }
                if (!task.steps.action) {
                    task.steps.action = { status: 'pending', data: null };
                }

                this.updateTaskStep('step2Status', 'completed');
                this.showGenerationResults(result);
                
                // Step 3: Show compliance review
                this.showComplianceReview(result);
                task.steps.compliance.status = result.complianceReview ? 'completed' : 'error';
                task.steps.compliance.data = result.complianceReview;
                this.updateTaskStep('step3Status', task.steps.compliance.status);
                
                // Step 4: Show action choices
                this.showActionChoices(result);
                task.steps.action.status = 'ready';
                this.updateTaskStep('step4Status', 'ready');

            } else {
                throw new Error(result.error || 'Generation failed');
            }
        } catch (error) {
            task.steps.generation.status = 'error';
            task.steps.generation.error = error.message;

            this.updateTaskStep('step2Status', 'error');
            this.showError('Generation failed: ' + error.message);
        } finally {
            this.saveTasks();
            this.renderTaskList();
        }
    }

    async openCodespace() {
        const task = this.tasks.get(this.currentTask);
        const codespaceBtn = document.getElementById('openCodespaceBtn');
        const codespaceUrl = codespaceBtn?.dataset.url || task?.steps.generation.data?.codespaceUrl;
        
        if (!codespaceUrl) {
            this.showError('No Codespace URL available. Please generate content first.');
            return;
        }

        console.log('🚀 Opening Codespace:', codespaceUrl);
        window.open(codespaceUrl, '_blank');
        
        if (task) {
            task.steps.action.status = 'completed';
            task.steps.action.data = { action: 'codespace', url: codespaceUrl };
            task.status = 'completed';
            this.saveTasks();
            this.renderTaskList();
        }
    }

    async createPullRequest() {
        const task = this.tasks.get(this.currentTask);
        const prBtn = document.getElementById('createPRBtn');
        const branchName = prBtn?.dataset.branchName || task?.steps.generation.data?.branchName;
        
        if (!branchName) {
            this.showError('No branch name available. Please generate content first.');
            return;
        }

        if (!task?.steps.generation.data) {
            this.showError('No generation data available. Please generate content first.');
            return;
        }

        try {
            console.log('🔀 Creating PR for branch:', branchName);
            
            const response = await fetch('/api/create-pr', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    taskName: this.currentTask,
                    branchName: branchName
                })
            });

            const result = await response.json();

            if (response.ok) {
                task.steps.action.status = 'completed';
                task.steps.action.data = { action: 'pr', prUrl: result.prUrl };
                task.status = 'completed';

                console.log('✅ PR created:', result.prUrl);
                window.open(result.prUrl, '_blank');
            } else {
                throw new Error(result.error || 'PR creation failed');
            }
        } catch (error) {
            console.error('❌ PR creation error:', error);
            this.showError('PR creation failed: ' + error.message);
        } finally {
            this.saveTasks();
            this.renderTaskList();
        }
    }

    // UI Updates
    renderTaskList() {
        const taskList = document.getElementById('taskList');
        taskList.innerHTML = '';

        if (this.tasks.size === 0) {
            taskList.innerHTML = `
                <div class="empty-state">
                    <p style="text-align: center; opacity: 0.7; padding: 2rem;">
                        No tasks yet.<br>Create your first task to get started!
                    </p>
                </div>
            `;
            return;
        }

        this.tasks.forEach((task, taskId) => {
            const taskElement = document.createElement('div');
            taskElement.className = `task-item ${this.currentTask === taskId ? 'active' : ''}`;
            taskElement.innerHTML = `
                <h4>${task.name}</h4>
                <p>${task.description || 'No description'}</p>
                <div class="task-status">
                    <div class="status-dot ${task.status}"></div>
                    <span>${this.getTaskStatusText(task.status)}</span>
                </div>
            `;
            
            taskElement.addEventListener('click', () => this.selectTask(taskId));
            taskList.appendChild(taskElement);
        });
    }

    updatePipelineView() {
        const task = this.tasks.get(this.currentTask);
        if (!task) return;

        document.getElementById('pipelineTitle').textContent = `${task.name} Pipeline`;

        // Update step statuses
        this.updateTaskStep('step1Status', task.steps.prompt.status);
        this.updateTaskStep('step2Status', task.steps.generation.status);
        this.updateTaskStep('step3Status', task.steps.compliance ? task.steps.compliance.status : 'pending');
        this.updateTaskStep('step4Status', task.steps.action.status);

        // Restore form data if available
        if (task.steps.prompt.data) {
            document.getElementById('branchName').value = task.steps.prompt.data.branchName;
        }

        // Show the prompt/issue body if available
        const promptDisplay = document.getElementById('promptDisplay');
        const promptContent = document.getElementById('promptContent');
        if (task.prompt) {
            promptContent.textContent = task.prompt;
            promptDisplay.style.display = 'block';
        } else {
            promptDisplay.style.display = 'none';
        }

        // Show results if available
        if (task.steps.generation.data) {
            this.showGenerationResults(task.steps.generation.data);
            
            // Show compliance review if available
            if (task.steps.compliance && task.steps.compliance.data) {
                this.showComplianceReview({ complianceReview: task.steps.compliance.data });
            } else if (task.steps.generation.data.complianceReview) {
                this.showComplianceReview(task.steps.generation.data);
            }
            
            this.showActionChoices(task.steps.generation.data);
        }

        // Enable/disable steps based on status
        document.getElementById('executeStep1').disabled = task.steps.prompt.status === 'running';
    }

    updateTaskStep(stepId, status) {
        const statusElement = document.getElementById(stepId);
        if (!statusElement) return;

        statusElement.innerHTML = this.getStepIcon(status);
    }

    showGenerationProgress() {
        document.getElementById('generationProgress').style.display = 'block';
        document.getElementById('generationResults').style.display = 'none';
    }

    showGenerationResults(result) {
        document.getElementById('generationProgress').style.display = 'none';
        document.getElementById('generationResults').style.display = 'block';
        
        const filesList = document.getElementById('filesList');
        filesList.innerHTML = result.files.map(file => `<li>${file}</li>`).join('');
        
        document.getElementById('branchName').textContent = result.branchName;
    }

    showActionChoices(result) {
        document.getElementById('actionChoices').style.display = 'block';
        
        // Store URLs for later use and enable buttons
        const codespaceBtn = document.getElementById('openCodespaceBtn');
        const prBtn = document.getElementById('createPRBtn');
        
        if (codespaceBtn && result.codespaceUrl) {
            codespaceBtn.dataset.url = result.codespaceUrl;
            codespaceBtn.disabled = false;
            codespaceBtn.textContent = '🚀 Open in Codespace';
            console.log('🔗 Codespace URL set:', result.codespaceUrl);
        }
        
        // Handle different workflow scenarios
        const actionDiv = document.getElementById('actionChoices');
        let messageDiv = actionDiv.querySelector('.workflow-message');
        if (!messageDiv) {
            messageDiv = document.createElement('div');
            messageDiv.className = 'workflow-message';
            messageDiv.style.cssText = 'margin: 1rem 0; padding: 1rem; border-radius: 4px;';
            actionDiv.appendChild(messageDiv);
        }
        
        if (result.pushed) {
            // Successfully pushed to remote - show PR option
            messageDiv.style.cssText += 'background: #e8f5e8; color: #2d5a2d;';
            messageDiv.innerHTML = `
                <p><strong>🚀 Code pushed to remote repository!</strong></p>
                <p>Your code has been generated, committed, and pushed to the <strong>${result.branchName}</strong> branch.</p>
            `;
            if (prBtn && result.branchName) {
                prBtn.dataset.branchName = result.branchName;
                prBtn.disabled = false;
                prBtn.style.display = 'inline-block';
                console.log('🌿 Branch name set:', result.branchName);
            }
        } else if (result.pushError) {
            // Push failed - show local-only message with error
            messageDiv.style.cssText += 'background: #fff3cd; color: #856404;';
            messageDiv.innerHTML = `
                <p><strong>⚠️ Push failed, but code is ready!</strong></p>
                <p>Your code has been generated and committed locally in the Codespace.</p>
                <p><small>Push error: ${result.pushError}</small></p>
                <p>You can push manually from the Codespace terminal if needed.</p>
            `;
            if (prBtn) {
                prBtn.style.display = 'none';
            }
        } else if (result.localOnly) {
            // Local-only workflow
            messageDiv.style.cssText += 'background: #e8f5e8; color: #2d5a2d;';
            messageDiv.innerHTML = `
                <p><strong>✅ Code ready in Codespace!</strong></p>
                <p>Your code has been generated and committed locally. Click "Open in Codespace" to view and edit the results.</p>
            `;
            if (prBtn) {
                prBtn.style.display = 'none';
            }
        } else if (prBtn && result.branchName) {
            prBtn.dataset.branchName = result.branchName;
            prBtn.disabled = false;
            prBtn.style.display = 'inline-block';
            console.log('🌿 Branch name set:', result.branchName);
        }
    }

    showComplianceReview(result) {
        if (result.complianceReview) {
            // Show compliance results
            document.getElementById('complianceResults').style.display = 'block';
            document.getElementById('complianceError').style.display = 'none';
            
            // Update score and summary
            document.getElementById('complianceScore').textContent = `${result.complianceReview.overallScore}/10`;
            document.getElementById('complianceSummary').textContent = result.complianceReview.summary;
            
            // Update suggestion count
            const suggestionCount = result.complianceReview.suggestions ? result.complianceReview.suggestions.length : 0;
            document.getElementById('suggestionCount').textContent = `${suggestionCount} suggestion${suggestionCount !== 1 ? 's' : ''}`;
            
            // Populate suggestions
            const suggestionsContent = document.getElementById('suggestionsContent');
            if (suggestionCount > 0) {
                suggestionsContent.innerHTML = result.complianceReview.suggestions.map(suggestion => `
                    <div class="suggestion-item">
                        <div class="suggestion-header">
                            <span class="suggestion-category ${suggestion.category.toLowerCase()}">${suggestion.category}</span>
                            <span class="suggestion-severity ${suggestion.severity.toLowerCase()}">${suggestion.severity}</span>
                        </div>
                        <div class="suggestion-title">${suggestion.title}</div>
                        <div class="suggestion-description">${suggestion.description}</div>
                        <div class="suggestion-recommendation">${suggestion.recommendation}</div>
                        ${suggestion.fileName ? `<div class="suggestion-filename">📁 ${suggestion.fileName}</div>` : ''}
                    </div>
                `).join('');
            } else {
                suggestionsContent.innerHTML = '<p style="text-align: center; color: #8c8c8c; padding: 1rem;">No specific suggestions at this time.</p>';
            }
            
            // Color code the score
            const scoreElement = document.getElementById('complianceScore');
            const score = parseInt(result.complianceReview.overallScore);
            if (score >= 8) {
                scoreElement.style.color = '#10b981'; // Green
            } else if (score >= 6) {
                scoreElement.style.color = '#fbbf24'; // Yellow
            } else {
                scoreElement.style.color = '#ef4444'; // Red
            }
            
        } else {
            // Show compliance error
            document.getElementById('complianceResults').style.display = 'none';
            document.getElementById('complianceError').style.display = 'block';
        }
    }

    showWelcomeState() {
        document.getElementById('welcomeState').style.display = 'block';
        document.getElementById('pipelineView').style.display = 'none';
    }

    showPipelineView() {
        document.getElementById('welcomeState').style.display = 'none';
        document.getElementById('pipelineView').style.display = 'block';
    }

    // Modal Management
    showNewTaskModal() {
        document.getElementById('taskModal').style.display = 'flex';
        document.getElementById('taskNameInput').focus();
    }

    closeTaskModal() {
        document.getElementById('taskModal').style.display = 'none';
        document.getElementById('taskForm').reset();
    }

    // Error Handling
    showError(message) {
        // Create or update error display
        let errorDiv = document.querySelector('.error-message');
        if (!errorDiv) {
            errorDiv = document.createElement('div');
            errorDiv.className = 'error error-message';
            errorDiv.style.margin = '1rem 0';
        }
        
        errorDiv.innerHTML = `
            <h3>❌ Error</h3>
            <p>${message}</p>
        `;

        // Insert error at top of pipeline container
        const container = document.getElementById('pipelineContainer');
        container.insertBefore(errorDiv, container.firstChild);

        // Auto-remove after 5 seconds
        setTimeout(() => {
            if (errorDiv.parentNode) {
                errorDiv.remove();
            }
        }, 5000);
    }

    // Utility Methods
    getTaskStatusText(status) {
        const statusMap = {
            'pending': 'Ready to start',
            'running': 'In progress',
            'completed': 'Completed',
            'error': 'Error occurred'
        };
        return statusMap[status] || status;
    }

    getStepIcon(status) {
        const iconMap = {
            'pending': '<i class="fas fa-circle"></i>',
            'running': '<i class="fas fa-spinner fa-spin"></i>',
            'completed': '<i class="fas fa-check-circle"></i>',
            'error': '<i class="fas fa-times-circle"></i>',
            'ready': '<i class="fas fa-exclamation-circle"></i>'
        };
        return iconMap[status] || iconMap.pending;
    }

    // Test Methods
    async testAgent() {
        const testBtn = document.getElementById('testAgentBtn');
        testBtn.disabled = true;
        testBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Testing...';

        try {
            console.log('🧪 Testing Azure Agent connection...');
            const response = await fetch('/api/test-agent', {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json'
                }
            });

            const result = await response.json();

            if (response.ok && result.success) {
                this.showSuccess(`✅ Agent test successful!\n\nAgent: ${result.agent.agentInfo?.name || 'Connected'}\nMethod: ${result.agent.method}\nEndpoint: ${result.agent.endpoint || 'Detected'}`);
            } else {
                this.showError(`❌ Agent test failed: ${result.error}`);
            }
        } catch (error) {
            this.showError(`❌ Agent test error: ${error.message}`);
        } finally {
            testBtn.disabled = false;
            testBtn.innerHTML = '<i class="fas fa-flask"></i> Test Agent';
        }
    }

    async testCompliance() {
        const testBtn = document.getElementById('testComplianceBtn');
        testBtn.disabled = true;
        testBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Testing...';

        try {
            console.log('🧪 Testing compliance review...');
            const response = await fetch('/api/test-compliance', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    testCode: `
===== FILE: test.py =====
import os
password = "hardcoded123"  # Security issue
def calculate(a, b):
    return a / b  # No error handling
    
def process_user_input(user_input):
    # No input validation
    exec(user_input)  # Security vulnerability
===== END OF test.py =====

===== FILE: app.js =====
const express = require('express');
const app = express();

app.get('/', (req, res) => {
    // No input validation
    const name = req.query.name;
    res.send('Hello ' + name);  // XSS vulnerability
});

app.listen(3000);  # No error handling
===== END OF app.js =====
                    `
                })
            });

            const result = await response.json();

            if (response.ok && result.success) {
                // Show compliance results in a modal or alert
                const review = result.review;
                const suggestionsCount = review.suggestions ? review.suggestions.length : 0;
                
                let message = `✅ Compliance review test successful!\n\n`;
                message += `Overall Score: ${review.overallScore}/10\n`;
                message += `Summary: ${review.summary}\n`;
                message += `Suggestions: ${suggestionsCount}\n\n`;
                
                if (suggestionsCount > 0) {
                    message += `Top suggestions:\n`;
                    review.suggestions.slice(0, 3).forEach((suggestion, index) => {
                        message += `${index + 1}. [${suggestion.severity}] ${suggestion.title}\n`;
                    });
                }

                this.showSuccess(message);
                
                // Also log detailed results to console
                console.log('📋 Detailed compliance review:', review);
            } else {
                this.showError(`❌ Compliance test failed: ${result.error}`);
                if (result.rawResponse) {
                    console.log('📋 Raw response:', result.rawResponse);
                }
            }
        } catch (error) {
            this.showError(`❌ Compliance test error: ${error.message}`);
        } finally {
            testBtn.disabled = false;
            testBtn.innerHTML = '<i class="fas fa-shield-alt"></i> Test Review';
        }
    }

    showSuccess(message) {
        alert(message); // Simple alert for now - you can enhance this with a modal later
    }

    // AI Resources Management
    async loadAIResources() {
        await this.loadAgents();
    }

    async loadDeployedModels() {
        const modelSelector = document.getElementById('modelSelector');
        
        try {
            console.log('🔍 Loading deployed models...');
            
            const response = await fetch('/api/deployed-models');
            const data = await response.json();

            if (data.success) {
                // Clear existing options
                modelSelector.innerHTML = '';

                if (data.models && data.models.length > 0) {
                    // Add default option
                    const defaultOption = document.createElement('option');
                    defaultOption.value = '';
                    defaultOption.textContent = 'Select a model...';
                    modelSelector.appendChild(defaultOption);

                    // Add model options
                    data.models.forEach(model => {
                        const option = document.createElement('option');
                        option.value = model.name;
                        option.textContent = model.name;
                        modelSelector.appendChild(option);
                    });

                    console.log(`✅ Loaded ${data.models.length} deployed models`);
                } else {
                    const noModelsOption = document.createElement('option');
                    noModelsOption.value = '';
                    noModelsOption.textContent = 'No models deployed';
                    modelSelector.appendChild(noModelsOption);
                    console.log('ℹ️ No deployed models found');
                }
            } else {
                throw new Error(data.error || 'Failed to load deployed models');
            }

        } catch (error) {
            console.error('❌ Failed to load deployed models:', error);
            modelSelector.innerHTML = '';
            const errorOption = document.createElement('option');
            errorOption.value = '';
            errorOption.textContent = 'Error loading models';
            modelSelector.appendChild(errorOption);
            
            this.showNotification('Failed to load deployed models', 'error');
        }
    }

    handleModelSelection(modelName) {
        if (modelName) {
            console.log(`🎯 Selected model: ${modelName}`);
            this.selectedModel = modelName;
            this.showNotification(`Selected model: ${modelName}`, 'success');
            
            // You can add additional logic here to use the selected model
            // For example, updating the agent service to use this specific model
        } else {
            this.selectedModel = null;
            console.log('🔄 No model selected');
        }
    }














    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        
        const iconMap = {
            'info': 'info-circle',
            'success': 'check-circle',
            'warning': 'exclamation-triangle',
            'error': 'times-circle'
        };
        
        notification.innerHTML = `
            <i class="fas fa-${iconMap[type] || 'info-circle'}"></i>
            <span>${message}</span>
        `;
        
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.classList.add('show');
        }, 100);
        
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }

    // Data Persistence
    saveTasks() {
        try {
            const data = {
                tasks: Array.from(this.tasks.entries()),
                currentTask: this.currentTask
            };
            localStorage.setItem('devPortalTasks', JSON.stringify(data));
        } catch (error) {
            console.warn('Failed to save tasks to localStorage:', error);
        }
    }

    loadTasks() {
        try {
            const data = localStorage.getItem('devPortalTasks');
            if (data) {
                const parsed = JSON.parse(data);
                this.tasks = new Map(parsed.tasks || []);
                this.currentTask = parsed.currentTask;
            }
        } catch (error) {
            console.warn('Failed to load tasks from localStorage:', error);
            this.tasks = new Map();
            this.currentTask = null;
        }
    }
}

// Global functions for modal and button handlers
function showNewTaskModal() {
    window.taskManager.showNewTaskModal();
}

function closeTaskModal() {
    window.taskManager.closeTaskModal();
}

// Resource management functions
function toggleResourceGroup(groupName) {
    const content = document.getElementById(`${groupName}Content`);
    const toggle = document.getElementById(`${groupName}Toggle`);
    
    if (content.classList.contains('expanded')) {
        content.classList.remove('expanded');
        toggle.classList.remove('expanded');
    } else {
        content.classList.add('expanded');
        toggle.classList.add('expanded');
    }
}



function selectAgent(agentId, agentName) {
    window.taskManager.selectAgent(agentId, agentName);
}

// Initialize the application
function deleteAllTasks() {
    const taskManager = window.taskManager;
    if (!taskManager) {
        console.error('TaskManager not initialized');
        return;
    }
    
    const taskCount = taskManager.tasks.size;
    if (taskCount === 0) {
        alert('No tasks to delete.');
        return;
    }
    
    const confirmMessage = `Are you sure you want to delete all ${taskCount} task(s)? This action cannot be undone.`;
    if (confirm(confirmMessage)) {
        // Clear all tasks
        taskManager.tasks.clear();
        taskManager.currentTask = null;
        
        // Save to localStorage
        taskManager.saveTasks();
        
        // Refresh the UI
        taskManager.renderTaskList();
        taskManager.showWelcomeState();
        
        console.log('All tasks deleted successfully');
    }
}

async function importGitHubIssues() {
    const taskManager = window.taskManager;
    if (!taskManager) {
        console.error('TaskManager not initialized');
        return;
    }

    const importBtn = document.getElementById('importIssuesBtn');
    const originalText = importBtn.innerHTML;
    
    try {
        // Show loading state
        importBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading...';
        importBtn.disabled = true;

        console.log('🔄 Fetching GitHub issues...');
        
        // Fetch issues from the server
        const response = await fetch('/api/github-issues?state=open');
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Failed to fetch GitHub issues');
        }

        if (data.issues.length === 0) {
            alert('No open GitHub issues found in the repository.');
            return;
        }

        // Confirm import
        const confirmMessage = `Found ${data.issues.length} open GitHub issues. Import them as tasks?`;
        if (!confirm(confirmMessage)) {
            return;
        }

        // Import issues as tasks
        let importedCount = 0;
        for (const issue of data.issues) {
            // Check if task already exists
            if (!taskManager.tasks.has(issue.id)) {
                taskManager.addTaskFromIssue(issue);
                importedCount++;
            }
        }

        // Save and refresh UI
        taskManager.saveTasks();
        taskManager.renderTaskList();

        console.log(`✅ Imported ${importedCount} GitHub issues as tasks`);
        alert(`Successfully imported ${importedCount} GitHub issues as tasks!`);

    } catch (error) {
        console.error('❌ Error importing GitHub issues:', error);
        alert(`Failed to import GitHub issues: ${error.message}`);
    } finally {
        // Restore button state
        importBtn.innerHTML = originalText;
        importBtn.disabled = false;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.taskManager = new TaskManager();
    
    // Add event listener for delete all tasks button
    const deleteAllBtn = document.getElementById('deleteAllTasksBtn');
    if (deleteAllBtn) {
        deleteAllBtn.addEventListener('click', deleteAllTasks);
    }
    
    // Add event listener for import GitHub issues button
    const importIssuesBtn = document.getElementById('importIssuesBtn');
    if (importIssuesBtn) {
        importIssuesBtn.addEventListener('click', importGitHubIssues);
    }
});

// Handle modal close on outside click
document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) {
        closeTaskModal();
    }
});