const { spawn } = require('child_process');
const readline = require('readline');

const child = spawn('node', ['mcp/server.js'], { cwd: process.cwd() });

const rl = readline.createInterface({
  input: child.stdout,
  output: child.stdin,
  terminal: false
});

// JSONRPCv2 call to list tools
const initCall = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: {
      name: 'test-client',
      version: '1.0.0'
    }
  }
};

console.log('Sending init:', JSON.stringify(initCall));
child.stdin.write(JSON.stringify(initCall) + '\n');

let initialized = false;
rl.on('line', (line) => {
  try {
    const msg = JSON.parse(line);
    console.log('Received:', JSON.stringify(msg, null, 2));
    
    if (!initialized && msg.result && msg.result.serverInfo) {
      initialized = true;
      // Now list tools
      const toolsCall = {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {}
      };
      console.log('\nSending tools/list:', JSON.stringify(toolsCall));
      child.stdin.write(JSON.stringify(toolsCall) + '\n');
    }
    
    if (msg.result && msg.result.tools) {
      console.log('\n✓ Tools list received successfully');
      console.log('Tools:', msg.result.tools.map(t => t.name).join(', '));
      
      // Try to call snapshot
      const snapshotCall = {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'snapshot',
          arguments: {
            url: 'https://www.saucedemo.com/',
            waitFor: 'domcontentloaded'
          }
        }
      };
      console.log('\nSending snapshot call...');
      child.stdin.write(JSON.stringify(snapshotCall) + '\n');
    }
    
    if (msg.id === 3) {
      console.log('\n✓ Snapshot result received');
      console.log('Result type:', typeof msg.result);
      if (msg.result && msg.result.content) {
        const content = msg.result.content[0];
        const data = JSON.parse(content.text);
        console.log('HTML length:', data.html ? data.html.length : 'N/A');
        console.log('Screenshot size:', data.screenshotBase64 ? data.screenshotBase64.length : 'N/A');
        process.exit(0);
      } else if (msg.error) {
        console.error('Error:', msg.error);
        process.exit(1);
      }
    }
  } catch (e) {
    console.error('Parse error:', e.message, '\nLine:', line);
  }
});

child.stderr.on('data', (data) => {
  console.error('SERVER STDERR:', data.toString());
});

rl.on('close', () => {
  console.log('Connection closed');
  process.exit(1);
});

setTimeout(() => {
  console.error('Timeout waiting for response');
  process.exit(1);
}, 30000);
