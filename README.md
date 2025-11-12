# PingPong Bot

A bot that monitors `ping()` events from the PingPong contract on Sepolia and responds with `pong()` calls.

## Features

- blocks tracking
- saving progress to json for restart recovery
- tracking processed pings to avoid duplications
- retring
- dynamic gas

## Setup

1. Configure `.env` file:
   - `RPC_URL`: Sepolia RPC endpoint
   - `PRIVATE_KEY`: Wallet private key
   - `CONTRACT_ADDRESS`: PingPong contract address on Sepolia
   - `START_BLOCK`: Starting block number (Optional) 

2. ```bash
   npm install
   ```

3. ```bash
   npm start
   ```

## Testing

Contract deployed using Remix IDE to Sepolia network using source code `PingPong.sol`, ping events are triggered by calling `ping()` from IDE
