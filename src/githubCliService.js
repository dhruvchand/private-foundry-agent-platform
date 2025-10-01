const { spawn, exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

class GitHubCliService {
    constructor(owner, repo, token) {
        this.owner = owner;
        this.repo = repo;
        this.repoFullName = `${owner}/${repo}`;
        this.token = token;
    }

    /**
     * Create a new Codespace for the repository
     */
    async createCodespace() {
        try {
            console.log(`🚀 Creating Codespace for repository ${this.repoFullName}...`);
            
            // Create Codespace from main branch (which always exists)
            const command = `gh codespace create --repo ${this.repoFullName} --machine basicLinux32gb`;
            console.log(`💻 Running: ${command}`);
            
            const { stdout, stderr } = await execAsync(command);
            
            if (stderr) {
                console.warn('⚠️ Codespace creation warnings:', stderr);
            }
            
            const codespaceName = stdout.trim();
            console.log(`✅ Codespace created: ${codespaceName}`);
            
            return {
                name: codespaceName,
                url: `https://github.com/codespaces/${codespaceName}`
            };
        } catch (error) {
            console.error('❌ Failed to create Codespace:', error.message);
            throw new Error(`Failed to create Codespace: ${error.message}`);
        }
    }

    /**
     * Wait for Codespace to be ready
     */
    async waitForCodespaceReady(codespaceName, maxWaitTimeMs = 300000) { // 5 minutes
        const startTime = Date.now();
        const pollInterval = 10000; // 10 seconds
        
        console.log(`⏳ Waiting for Codespace "${codespaceName}" to be ready...`);
        
        while (Date.now() - startTime < maxWaitTimeMs) {
            try {
                // Get all codespaces as JSON and parse in Node.js instead of using jq
                const command = `gh codespace list --json name,state`;
                const { stdout } = await execAsync(command);
                const codespaces = JSON.parse(stdout);
                
                // Find our specific codespace
                const codespace = codespaces.find(cs => cs.name === codespaceName);
                
                if (!codespace) {
                    throw new Error(`Codespace "${codespaceName}" not found`);
                }
                
                const state = codespace.state;
                console.log(`📋 Codespace state: ${state}`);
                
                if (state === 'Available') {
                    console.log(`✅ Codespace "${codespaceName}" is ready!`);
                    return true;
                }
                
                if (state === 'Failed' || state === 'Shutdown') {
                    throw new Error(`Codespace failed to start. State: ${state}`);
                }
                
                // Wait before next poll
                await new Promise(resolve => setTimeout(resolve, pollInterval));
                
            } catch (error) {
                if (Date.now() - startTime >= maxWaitTimeMs) break;
                console.warn(`⚠️ Error checking Codespace state, retrying in ${pollInterval/1000}s...`);
                console.warn(`   Error: ${error.message}`);
                await new Promise(resolve => setTimeout(resolve, pollInterval));
            }
        }
        
        throw new Error(`Codespace "${codespaceName}" did not become ready within ${maxWaitTimeMs / 1000} seconds`);
    }

    /**
     * Run GitHub Copilot CLI command in Codespace with proper setup
     */
    async runCopilotInCodespace(codespaceName, branchName, prompt) {
        try {
            console.log(`🤖 Setting up and running Copilot in Codespace "${codespaceName}"`);
            
            // Dynamically find the workspace directory
            let workspaceDir = `/workspaces/${this.repo}`;
            
            // Step 0: Find the actual workspace directory
            console.log(`🔍 Finding workspace directory...`);
            try {
                // List all directories in /workspaces
                const lsCommand = `gh cs ssh -c ${codespaceName} -- "ls -1 /workspaces"`;
                const { stdout: lsOutput } = await execAsync(lsCommand, { timeout: 30000 });
                console.log('📁 Available workspaces:', lsOutput.trim());
                
                // Get the first directory (should be the repository)
                const dirs = lsOutput.trim().split('\n').filter(d => d.trim());
                if (dirs.length > 0) {
                    workspaceDir = `/workspaces/${dirs[0]}`;
                    console.log(`📍 Using workspace directory: ${workspaceDir}`);
                    
                    // Verify it's a git repository
                    const gitCheckCommand = `gh cs ssh -c ${codespaceName} -- "cd ${workspaceDir} && git status"`;
                    await execAsync(gitCheckCommand, { timeout: 15000 });
                    console.log('✅ Workspace directory is a valid git repository');
                } else {
                    throw new Error('No directories found in /workspaces');
                }
                
            } catch (error) {
                console.warn('⚠️ Workspace directory discovery failed:', error.message);
                console.log(`💡 Falling back to default: ${workspaceDir}`);
            }
            
            // Step 1: Install Copilot CLI in the Codespace
            console.log('📦 Installing Copilot CLI...');
            const installCommand = `gh cs ssh -c ${codespaceName} -- "npm install -g @github/copilot"`;
            await execAsync(installCommand, { timeout: 180000 }); // 3 minutes for npm install
            console.log('✅ Copilot CLI installed');
            
            // Step 1.5: Authenticate GitHub CLI in the Codespace
            console.log('🔐 Authenticating GitHub CLI in Codespace...');
            const authCommand = `gh cs ssh -c ${codespaceName} -- "echo '${this.token}' | gh auth login --with-token"`;
            await execAsync(authCommand, { timeout: 30000 });
            console.log('✅ GitHub CLI authenticated');
            
            // Step 2: Navigate to workspace and fetch latest changes
            console.log(`🔄 Navigating to workspace and fetching latest changes...`);
            const fetchAllCommand = `gh cs ssh -c ${codespaceName} -- "cd ${workspaceDir} && git fetch origin"`;
            await execAsync(fetchAllCommand, { timeout: 30000 });
            
            console.log(`🌿 Checking out branch "${branchName}"...`);
            const checkoutCommand = `gh cs ssh -c ${codespaceName} -- "cd ${workspaceDir} && git checkout ${branchName}"`;
            await execAsync(checkoutCommand, { timeout: 30000 });
            console.log('✅ Branch checked out');
            
            // Step 3: Run Copilot with the prompt from the workspace directory
            console.log(`🤖 Running Copilot with prompt: "${prompt}"`);
            const escapedPrompt = prompt.replace(/"/g, '\\"');
            // Set GitHub token environment variable AND use authenticated CLI for Copilot
            const copilotCommand = `gh cs ssh -c ${codespaceName} -- "cd ${workspaceDir} && export GITHUB_TOKEN=${this.token} && copilot -p \\"${escapedPrompt}\\" --allow-all-tools"`;
            
            console.log(`💻 Running: ${copilotCommand}`);
            const { stdout: copilotOutput, stderr } = await execAsync(copilotCommand, { 
                timeout: 300000, // 5 minutes timeout for Copilot
                maxBuffer: 10 * 1024 * 1024 // 10MB buffer
            });
            
            if (stderr) {
                console.warn('⚠️ Copilot warnings:', stderr);
            }
            
            console.log(`✅ Copilot completed (${copilotOutput.length} characters)`);
            
            // Step 4: Check what files were created
            console.log('📋 Checking generated files...');
            const statusCommand = `gh cs ssh -c ${codespaceName} -- "cd ${workspaceDir} && git status --porcelain"`;
            const { stdout: gitStatus } = await execAsync(statusCommand, { timeout: 30000 });
            
            let commitMessage = null;
            
            if (gitStatus.trim()) {
                console.log('📄 Files created/modified:');
                console.log(gitStatus);
                
                // Step 5: Add all files to git
                console.log('📄 Adding files to git...');
                const addCommand = `gh cs ssh -c ${codespaceName} -- "cd ${workspaceDir} && git add ."`;
                await execAsync(addCommand, { timeout: 30000 });
                
                // Step 6: Commit changes locally
                console.log('💾 Committing changes locally...');
                commitMessage = `Add Copilot-generated code for: ${prompt}`;
                const commitCommand = `gh cs ssh -c ${codespaceName} -- "cd ${workspaceDir} && git commit -m \\"${commitMessage}\\""`;
                await execAsync(commitCommand, { timeout: 30000 });
                console.log('✅ Code committed locally!');
                
                // Step 7: Push to remote repository
                console.log('🚀 Pushing changes to remote repository...');
                try {
                    // First ensure GitHub CLI is authenticated in the Codespace
                    const authCommand = `gh cs ssh -c ${codespaceName} -- "gh auth status"`;
                    await execAsync(authCommand, { timeout: 15000 });
                    console.log('✅ GitHub CLI authenticated in Codespace');
                    console.log(`📂 Current workspace directory: "${workspaceDir}"`);
                    
                    // Debug: Check if we're in the right directory and it's a git repo
                    const debugCommand = `gh cs ssh -c ${codespaceName} -- "echo 'Current working directory:' && pwd && echo 'Listing workspaces:' && ls -la /workspaces && echo 'Checking target directory:' && ls -la '${workspaceDir}' 2>/dev/null || echo 'Directory not found' && echo 'Trying git status:' && cd '${workspaceDir}' && git status --porcelain"`;
                    const { stdout: debugOutput } = await execAsync(debugCommand, { timeout: 15000 });
                    console.log('🔍 Debug info:', debugOutput);
                    
                    // Get the repository URL from git remote (with fallback directory discovery)
                    let remoteUrl;
                    try {
                        const remoteCommand = `gh cs ssh -c ${codespaceName} -- "cd '${workspaceDir}' && git remote get-url origin"`;
                        const { stdout } = await execAsync(remoteCommand, { timeout: 15000 });
                        remoteUrl = stdout.trim();
                    } catch (error) {
                        console.warn('⚠️ Failed to get remote URL from expected directory, trying to find git repo...');
                        // Try to find any git repository in /workspaces
                        const findGitCommand = `gh cs ssh -c ${codespaceName} -- "find /workspaces -name '.git' -type d 2>/dev/null | head -1"`;
                        const { stdout: gitDir } = await execAsync(findGitCommand, { timeout: 15000 });
                        if (gitDir.trim()) {
                            workspaceDir = gitDir.trim().replace('/.git', '');
                            console.log(`🔄 Found git repository at: ${workspaceDir}`);
                            
                            const remoteCommand = `gh cs ssh -c ${codespaceName} -- "cd '${workspaceDir}' && git remote get-url origin"`;
                            const { stdout } = await execAsync(remoteCommand, { timeout: 15000 });
                            remoteUrl = stdout.trim();
                        } else {
                            throw new Error('No git repository found in /workspaces');
                        }
                    }
                    console.log('📍 Remote repository:', remoteUrl);
                    
                    // Setup git to use GitHub CLI token for authentication
                    const tokenCommand = `gh cs ssh -c ${codespaceName} -- "gh auth token"`;
                    const { stdout: token } = await execAsync(tokenCommand, { timeout: 10000 });
                    const authToken = token.trim();
                    
                    // Convert HTTPS URL to use token authentication
                    let authUrl = remoteUrl.trim();
                    if (authUrl.startsWith('https://github.com/')) {
                        authUrl = authUrl.replace('https://github.com/', `https://x-access-token:${authToken}@github.com/`);
                    }
                    
                    // Set the authenticated remote URL temporarily
                    const setRemoteCommand = `gh cs ssh -c ${codespaceName} -- "cd ${workspaceDir} && git remote set-url origin '${authUrl}'"`;
                    await execAsync(setRemoteCommand, { timeout: 15000 });
                    console.log('🔐 Updated remote URL with authentication token');
                    
                    // Now push using git with the authenticated URL
                    const pushCommand = `gh cs ssh -c ${codespaceName} -- "cd ${workspaceDir} && git push -u origin ${branchName}"`;
                    await execAsync(pushCommand, { timeout: 60000 });
                    console.log('✅ Successfully pushed changes to remote repository!');
                    
                    // Restore original remote URL (remove token)
                    const restoreRemoteCommand = `gh cs ssh -c ${codespaceName} -- "cd '${workspaceDir}' && git remote set-url origin '${remoteUrl}'"`;
                    await execAsync(restoreRemoteCommand, { timeout: 15000 });
                    console.log('🔄 Restored original remote URL');
                    
                    // Get the changed files from the last commit for compliance review
                    console.log('📄 Getting changed files from last commit...');
                    const changedFilesCommand = `gh cs ssh -c ${codespaceName} -- "cd '${workspaceDir}' && git diff --name-only HEAD~1 HEAD"`;
                    const { stdout: changedFilesList } = await execAsync(changedFilesCommand, { timeout: 15000 });
                    
                    // Get the actual file contents of changed files
                    const changedFilesContent = await this.getChangedFilesContent(codespaceName, workspaceDir, changedFilesList.trim());
                    console.log(`📋 Retrieved content for ${changedFilesContent.split('=====').length - 1} changed files`);
                    
                    return {
                        success: true,
                        content: copilotOutput.trim(),
                        prompt: prompt,
                        branchName: branchName,
                        commitMessage: commitMessage,
                        pushed: true,
                        localOnly: false,
                        changedFiles: changedFilesContent
                    };
                    
                } catch (pushError) {
                    console.warn('⚠️ Failed to push to remote:', pushError.message);
                    console.log('💡 Code is committed locally in Codespace - you can push manually if needed');
                    
                    // Still get changed files for compliance review even if push failed
                    let changedFilesContent = 'No changed files available due to push failure.';
                    try {
                        console.log('📄 Getting changed files from last commit (local)...');
                        const changedFilesCommand = `gh cs ssh -c ${codespaceName} -- "cd '${workspaceDir}' && git diff --name-only HEAD~1 HEAD"`;
                        const { stdout: changedFilesList } = await execAsync(changedFilesCommand, { timeout: 15000 });
                        changedFilesContent = await this.getChangedFilesContent(codespaceName, workspaceDir, changedFilesList.trim());
                    } catch (error) {
                        console.warn('⚠️ Could not get changed files:', error.message);
                    }
                    
                    return {
                        success: true,
                        content: copilotOutput.trim(),
                        prompt: prompt,
                        branchName: branchName,
                        commitMessage: commitMessage,
                        pushed: false,
                        localOnly: true,
                        pushError: pushError.message,
                        changedFiles: changedFilesContent
                    };
                }
            } else {
                console.log('ℹ️ No files were modified by Copilot - check Copilot output for suggestions');
            }
            
            console.log('✅ All steps completed successfully!');
            
            return {
                success: true,
                content: copilotOutput.trim(),
                prompt: prompt,
                branchName: branchName,
                commitMessage: commitMessage,
                pushed: false,
                localOnly: true, // No files to push
                changedFiles: 'No files were modified by Copilot. Check the Copilot output above for suggestions and guidance.'
            };
            
        } catch (error) {
            console.error('❌ Failed to run Copilot workflow:', error.message);
            console.error('   Full error:', error);
            throw new Error(`Copilot workflow failed: ${error.message}`);
        }
    }

    /**
     * Delete Codespace after use (optional cleanup)
     */
    async deleteCodespace(codespaceName) {
        try {
            console.log(`🗑️ Deleting Codespace "${codespaceName}"...`);
            
            const command = `gh codespace delete -c ${codespaceName} --force`;
            await execAsync(command);
            
            console.log(`✅ Codespace "${codespaceName}" deleted`);
            return true;
            
        } catch (error) {
            console.warn('⚠️ Failed to delete Codespace:', error.message);
            return false;
        }
    }

    /**
     * Get Codespace URL
     */
    getCodespaceUrl(codespaceName) {
        return `https://github.com/codespaces/${codespaceName}`;
    }

    /**
     * Get content of changed files for compliance review
     */
    async getChangedFilesContent(codespaceName, workspaceDir, changedFilesList) {
        try {
            if (!changedFilesList) {
                return 'No files were changed in the last commit.';
            }

            const files = changedFilesList.split('\n').filter(f => f.trim());
            let allContent = '';

            for (const file of files) {
                try {
                    console.log(`📖 Reading file: ${file}`);
                    const catCommand = `gh cs ssh -c ${codespaceName} -- "cd '${workspaceDir}' && cat '${file}'"`;
                    const { stdout: fileContent } = await execAsync(catCommand, { timeout: 30000 });
                    
                    allContent += `\n===== FILE: ${file} =====\n`;
                    allContent += fileContent;
                    allContent += `\n===== END OF ${file} =====\n`;
                } catch (error) {
                    console.warn(`⚠️ Could not read file ${file}:`, error.message);
                    allContent += `\n===== FILE: ${file} =====\n`;
                    allContent += `[Error reading file: ${error.message}]`;
                    allContent += `\n===== END OF ${file} =====\n`;
                }
            }

            return allContent || 'No readable files found in the changes.';
        } catch (error) {
            console.error('❌ Failed to get changed files content:', error.message);
            return `Error retrieving changed files: ${error.message}`;
        }
    }

    /**
     * Complete workflow: Create Codespace, run Copilot, return results
     */
    async generateWithCopilot(branchName, prompt) {
        let codespaceName = null;
        
        try {
            // Step 1: Create Codespace from main branch
            const codespace = await this.createCodespace();
            codespaceName = codespace.name;
            
            // Step 2: Wait for Codespace to be ready
            await this.waitForCodespaceReady(codespaceName);
            
            // Step 3: Run Copilot workflow in Codespace
            const copilotResult = await this.runCopilotInCodespace(codespaceName, branchName, prompt);
            
            // Step 4: Return results with Codespace info
            return {
                success: true,
                content: copilotResult.content,
                prompt: prompt,
                branchName: branchName,
                commitMessage: copilotResult.commitMessage,
                pushed: copilotResult.pushed,
                localOnly: copilotResult.localOnly,
                pushError: copilotResult.pushError,
                changedFiles: copilotResult.changedFiles, // Forward the changed files for compliance review
                codespace: {
                    name: codespaceName,
                    url: this.getCodespaceUrl(codespaceName)
                }
            };
            
        } catch (error) {
            // Cleanup on error
            if (codespaceName) {
                console.log(`🔄 Cleaning up Codespace "${codespaceName}" due to error...`);
                await this.deleteCodespace(codespaceName);
            }
            throw error;
        }
    }
}

module.exports = GitHubCliService;