import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
const RPC_URL = process.env.RPC_URL;
const PRIVATE_KEY = process.env.PRIVATE_KEY;
const START_BLOCK = parseInt(process.env.START_BLOCK || '0');
const STATE_FILE = path.join(__dirname, 'bot-state.json');
const CONTRACT_ABI = [
  {
    inputs: [],
    stateMutability: 'nonpayable',
    type: 'constructor'
  },
  {
    anonymous: false,
    inputs: [
      {
        indexed: false,
        internalType: 'address',
        name: 'pinger',
        type: 'address'
      }
    ],
    name: 'NewPinger',
    type: 'event'
  },
  {
    anonymous: false,
    inputs: [],
    name: 'Ping',
    type: 'event'
  },
  {
    anonymous: false,
    inputs: [
      {
        indexed: false,
        internalType: 'bytes32',
        name: 'txHash',
        type: 'bytes32'
      }
    ],
    name: 'Pong',
    type: 'event'
  },
  {
    inputs: [
      {
        internalType: 'address',
        name: '_pinger',
        type: 'address'
      }
    ],
    name: 'changePinger',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function'
  },
  {
    inputs: [],
    name: 'ping',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function'
  },
  {
    inputs: [],
    name: 'pinger',
    outputs: [
      {
        internalType: 'address',
        name: '',
        type: 'address'
      }
    ],
    stateMutability: 'view',
    type: 'function'
  },
  {
    inputs: [
      {
        internalType: 'bytes32',
        name: '_txHash',
        type: 'bytes32'
      }
    ],
    name: 'pong',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function'
  }
];


export {
  CONTRACT_ADDRESS,
  RPC_URL,
  PRIVATE_KEY,
  START_BLOCK,
  STATE_FILE,
  CONTRACT_ABI
};

