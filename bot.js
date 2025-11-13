import { ethers } from 'ethers';
import fs from 'fs';
import { CONTRACT_ADDRESS, RPC_URL, PRIVATE_KEY, START_BLOCK, STATE_FILE, CONTRACT_ABI } from './config.js';

class PingPongBot {
  constructor() {
    this.provider = null;
    this.wallet = null;
    this.contract = null;
    this.state = this.loadState();
    this.isProcessing = false;
    this.pendingTransactions = this.loadPendingTransactions();
  }

  loadState() {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const data = fs.readFileSync(STATE_FILE, 'utf8');
        const state = JSON.parse(data);
        const pingCount = state.processedPings ? Object.keys(state.processedPings).length : 0;
        console.log(
          `Loaded state: lastProcessedBlock=${state.lastProcessedBlock}, processedPings=${pingCount}`
        );
        return state;
      }
    } catch (error) {
      console.error('Error loading state:', error);
    }

    const initialState = {
      startBlock: START_BLOCK || 0,
      lastProcessedBlock: START_BLOCK || 0,
      processedPings: {},
      pendingTransactions: {},
      botAddress: null
    };
    this.saveState(initialState);
    return initialState;
  }

  loadPendingTransactions() {
    const map = new Map();
    if (this.state.pendingTransactions) {
      for (const [pingTxHash, txHash] of Object.entries(this.state.pendingTransactions)) {
        map.set(pingTxHash, txHash);
      }
      if (map.size > 0) {
        console.log(`Loaded ${map.size} pending transaction(s) from state`);
      }
    }
    return map;
  }

  savePendingTransactions() {
    if (!this.state.pendingTransactions) {
      this.state.pendingTransactions = {};
    }
    this.state.pendingTransactions = Object.fromEntries(this.pendingTransactions);
    this.saveState();
  }

  saveState(state = null) {
    try {
      const stateToSave = state || this.state;
      fs.writeFileSync(STATE_FILE, JSON.stringify(stateToSave, null, 2));
    } catch (error) {
      throw new Error(`Failed to save state: ${error.message}`);
    }
  }

  async initialize() {
    try {
      this.provider = new ethers.JsonRpcProvider(RPC_URL);

      const network = await this.provider.getNetwork();
      console.log(`Connected to network: ${network.name} (chainId: ${network.chainId})`);

      this.wallet = new ethers.Wallet(PRIVATE_KEY, this.provider);
      console.log(`Bot wallet address: ${this.wallet.address}`);

      if (!this.state.botAddress) {
        this.state.botAddress = this.wallet.address;
        this.saveState();
      }

      this.contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, this.wallet);

      if (this.state.startBlock === 0) {
        if (START_BLOCK > 0) {
          this.state.startBlock = START_BLOCK;
          this.state.lastProcessedBlock = START_BLOCK;
        } else {
          const currentBlock = await this.provider.getBlockNumber();
          this.state.startBlock = currentBlock;
          this.state.lastProcessedBlock = currentBlock;
          console.log(`No start block specified, using current block: ${currentBlock}`);
        }
        this.saveState();
      }

      console.log(`Starting from block: ${this.state.startBlock}`);
      console.log(`Last processed block: ${this.state.lastProcessedBlock}`);
    } catch (error) {
      console.error('Error initializing bot:', error);
    }
  }

  async processHistoricalPings() {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      const currentBlock = await this.provider.getBlockNumber();
      const fromBlock = this.state.lastProcessedBlock + 1;

      if (fromBlock > currentBlock) {
        console.log(
          `Waiting for new blocks. Current: ${currentBlock}, Last processed: ${this.state.lastProcessedBlock}`
        );
        this.isProcessing = false;
        return;
      }

      console.log(`Scanning blocks ${fromBlock} to ${currentBlock} for ping events...`);

      const batchSize = 1000;
      let processedCount = 0;

      for (let start = fromBlock; start <= currentBlock; start += batchSize) {
        const end = Math.min(start + batchSize - 1, currentBlock);

        try {
          const filter = this.contract.filters.Ping();
          const events = await this.contract.queryFilter(filter, start, end);

          for (const event of events) {
            await this.handlePingEvent(event);
            processedCount++;
          }

          this.state.lastProcessedBlock = end;
          this.saveState();

          console.log(`Processed ${events.length} ping events in blocks ${start}-${end}`);

          await this.sleep(100);
        } catch (error) {
          console.error(`Error processing blocks ${start}-${end}:`, error);
          await this.sleep(1000);
          this.isProcessing = false;
          return;
        }
      }

      console.log(`Historical scan complete. Processed ${processedCount} new ping events.`);
    } catch (error) {
      console.error('Error in processHistoricalPings:', error.message);
    } finally {
      this.isProcessing = false;
    }
  }

  async handlePingEvent(event) {
    const pingTxHash = event.transactionHash;

    if (this.state.processedPings[pingTxHash]) {
      console.log(`Skipping already processed ping: ${pingTxHash}`);
      return;
    }

    if (this.pendingTransactions.has(pingTxHash)) {
      console.log(`Ping ${pingTxHash} already has pending pong transaction`);
      return;
    }

    console.log(`New ping detected at block ${event.blockNumber}, tx: ${pingTxHash}`);

    try {
      await this.sendPong(pingTxHash);

      this.state.processedPings[pingTxHash] = true;
      this.saveState();
    } catch (error) {
      console.error(`Error handling ping ${pingTxHash}:`, error.message);
    }
  }

  async sendPong(pingTxHash) {
    const maxRetries = 5;
    let retryCount = 0;

    while (retryCount < maxRetries) {
      try {
        const nonce = await this.wallet.getNonce('pending');

        const feeData = await this.provider.getFeeData();
        const gasPrice = feeData.gasPrice;
        const gasPriceWithBuffer = (gasPrice * 120n) / 100n;

        let gasLimit;
        try {
          gasLimit = await this.contract.pong.estimateGas(pingTxHash);
          gasLimit = (gasLimit * 120n) / 100n;
        } catch (error) {
          gasLimit = 100000n;
        }

        console.log(
          `Sending pong for ping ${pingTxHash} (nonce: ${nonce}, gasPrice: ${gasPriceWithBuffer})`
        );

        const tx = await this.contract.pong(pingTxHash, {
          nonce: nonce,
          gasPrice: gasPriceWithBuffer,
          gasLimit: gasLimit
        });

        this.pendingTransactions.set(pingTxHash, tx.hash);
        this.savePendingTransactions();
        console.log(`Pong transaction submitted: ${tx.hash} for ping ${pingTxHash}`);

        const receipt = await tx.wait();
        console.log(
          `Pong confirmed: ${tx.hash} (block: ${receipt.blockNumber}, gasUsed: ${receipt.gasUsed})`
        );

        this.pendingTransactions.delete(pingTxHash);
        this.savePendingTransactions();

        return receipt;
      } catch (error) {
        retryCount++;
        console.error(`Error sending pong (attempt ${retryCount}/${maxRetries}):`, error.message);
        await this.sleep(1000 * retryCount);
      }
    }

    throw new Error(`Failed to send pong after ${maxRetries} attempts`);
  }

  async startEventListener() {
    console.log('Starting event listener for new ping events...');

    this.provider.on('block', async (blockNumber) => {
      try {
        const filter = this.contract.filters.Ping();
        const events = await this.contract.queryFilter(filter, blockNumber, blockNumber);

        for (const event of events) {
          await this.handlePingEvent(event);
        }
      } catch (error) {
        console.error('Error in block listener:', error.message);
      }
    });

    setInterval(() => {
      this.processHistoricalPings();
    }, 30000);
  }

  async checkPendingTransactions() {
    for (const [pingTxHash, txHash] of this.pendingTransactions.entries()) {
      try {
        const receipt = await this.provider.getTransactionReceipt(txHash);
        if (receipt) {
          if (receipt.status === 1) {
            console.log(`Pending transaction ${txHash} confirmed`);
            this.pendingTransactions.delete(pingTxHash);
            this.savePendingTransactions();
            if (!this.state.processedPings[pingTxHash]) {
              this.state.processedPings[pingTxHash] = true;
              this.saveState();
            }
          } else {
            console.log(`Pending transaction ${txHash} failed`);
            this.pendingTransactions.delete(pingTxHash);
            this.savePendingTransactions();
          }
        } else {
          const tx = await this.provider.getTransaction(txHash);
          if (!tx) {
            console.log(`Pending transaction ${txHash} not found in mempool, removing`);
            this.pendingTransactions.delete(pingTxHash);
            this.savePendingTransactions();
          }
        }
      } catch (error) {
        if (error.code === 'NOT_FOUND' || error.message.includes('not found')) {
          console.log(`Pending transaction ${txHash} not found, removing`);
          this.pendingTransactions.delete(pingTxHash);
          this.savePendingTransactions();
        }
      }
    }
  }

  async checkPendingTransactionsOnStartup() {
    if (this.pendingTransactions.size === 0) return;

    console.log(`Checking ${this.pendingTransactions.size} pending transaction(s) from previous session...`);

    for (const [pingTxHash, txHash] of this.pendingTransactions.entries()) {
      try {
        const receipt = await this.provider.getTransactionReceipt(txHash);
        if (receipt) {
          if (receipt.status === 1) {
            console.log(`Pending transaction ${txHash} already confirmed`);
            this.pendingTransactions.delete(pingTxHash);
            if (!this.state.processedPings[pingTxHash]) {
              this.state.processedPings[pingTxHash] = true;
              this.saveState();
            }
          } else {
            console.log(`Pending transaction ${txHash} failed`);
            this.pendingTransactions.delete(pingTxHash);
          }
        } else {
          const tx = await this.provider.getTransaction(txHash);
          if (!tx) {
            console.log(`Pending transaction ${txHash} not found, will retry`);
            this.pendingTransactions.delete(pingTxHash);
          } else {
            console.log(`Pending transaction ${txHash} still pending`);
          }
        }
      } catch (error) {
        console.log(`Error checking pending transaction ${txHash}: ${error.message}`);
      }
    }

    this.savePendingTransactions();
  }

  async start() {
    try {
      await this.initialize();

      await this.checkPendingTransactionsOnStartup();

      await this.processHistoricalPings();

      await this.startEventListener();

      setInterval(() => {
        this.checkPendingTransactions();
      }, 10000);

      setInterval(() => {
        this.processHistoricalPings();
      }, 60000);

      console.log(`Bot address: ${this.state.botAddress}`);
      console.log(`Start block: ${this.state.startBlock}`);
    } catch (error) {
      console.error('Fatal error:', error);
      process.exit(1);
    }
  }

  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

const bot = new PingPongBot();

bot.start().catch((error) => {
  console.error('Failed to start bot:', error);
  process.exit(1);
});
