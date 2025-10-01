// GitHub CLI validation utility
const { exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

class GitHubCliValidator {
    static async validateSetup() {
        const checks = [];
        
        try {
            // Check 1: GitHub CLI installed
            console.log('🔍 Checking GitHub CLI installation...');
            await execAsync('gh --version');
            checks.push({ name: 'GitHub CLI installed', status: '✅' });
        } catch (error) {
            checks.push({ name: 'GitHub CLI installed', status: '❌', error: 'GitHub CLI not found. Install: https://cli.github.com/' });
        }

        try {
            // Check 2: GitHub CLI authenticated
            console.log('🔍 Checking GitHub CLI authentication...');
            await execAsync('gh auth status');
            checks.push({ name: 'GitHub CLI authenticated', status: '✅' });
        } catch (error) {
            checks.push({ name: 'GitHub CLI authenticated', status: '❌', error: 'Run: gh auth login' });
        }

        try {
            // Check 3: Codespaces extension available
            console.log('🔍 Checking GitHub Codespaces support...');
            await execAsync('gh codespace --help');
            checks.push({ name: 'Codespaces support', status: '✅' });
        } catch (error) {
            checks.push({ name: 'Codespaces support', status: '❌', error: 'Codespaces not available in your GitHub CLI version' });
        }

        try {
            // Check 4: Copilot CLI available
            console.log('🔍 Checking GitHub Copilot CLI...');
            await execAsync('gh copilot --help');
            checks.push({ name: 'Copilot CLI', status: '✅' });
        } catch (error) {
            checks.push({ name: 'Copilot CLI', status: '❌', error: 'Install: gh extension install github/gh-copilot' });
        }

        // Display results
        console.log('\n📋 GitHub CLI Setup Validation:');
        console.log('================================');
        
        let allPassed = true;
        checks.forEach(check => {
            if (check.status === '✅') {
                console.log(`${check.status} ${check.name}`);
            } else {
                console.log(`${check.status} ${check.name}: ${check.error}`);
                allPassed = false;
            }
        });

        if (allPassed) {
            console.log('\n🎉 All GitHub CLI checks passed! Ready to use GitHub Copilot integration.');
        } else {
            console.log('\n⚠️  Some GitHub CLI setup issues detected. Please resolve them before using the Copilot integration.');
            console.log('\n📚 Setup Guide:');
            console.log('1. Install GitHub CLI: https://cli.github.com/');
            console.log('2. Authenticate: gh auth login');
            console.log('3. Install Copilot: gh extension install github/gh-copilot');
        }

        return allPassed;
    }
}

module.exports = GitHubCliValidator;