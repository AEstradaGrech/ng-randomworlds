import { EventEmitter, inject, Injectable} from '@angular/core';
import WordsCoin from 'src/app/core/scripts/wordsCoin';
import Web3 from 'web3';
import Collection from 'src/app/core/scripts/immutableCollection';
import CustomChars from 'src/app/core/scripts/customCharacters';
import CustomCharsFactory from 'src/app/core/scripts/customCharsFactory';
import { firstValueFrom, forkJoin, Observable } from 'rxjs';
import { CustomCharsCatalogue, CollectionSummary, ModelInfo, TokenDetails, WalletNFT, CharacterMetadata, CharacterProfile, WordsToken } from 'src/app/core/interfaces/business/smart-contract.interface';
import { HttpClient } from '@angular/common/http';
import GameSession from 'src/app/core/scripts/gameSession';
import { PlayerGameSession, TxError } from '../models/smart-contract.interfaces';
import { replaceEndpoint } from 'src/app/core/constants/configs/nft-card';
import { environment } from 'src/environments/environment';
import { injectWeb3 } from 'src/app/core/utilities/web3';
import { WalletDiscoveryService } from '../../shared/services/wallet-discovery.service';
import { Router } from '@angular/router';
import { AuthService } from 'src/app/core/services/auth/auth.service';
import immutableFactory from 'src/app/core/scripts/immutableFactory';
import { checkAddresses } from 'src/app/core/utilities/addressComparator';

@Injectable({
  providedIn: 'root'
})
export class SmartContractsService {

  private _web3 = injectWeb3();
  public immutableFactory:any;
  public collectionAddresses: string[] = [];
  public onPaymentReceipt: EventEmitter<any> = new EventEmitter<any>();
  public onPaymentError: EventEmitter<any> = new EventEmitter<any>();
  public onTxReceipt: EventEmitter<any> = new EventEmitter<any>()
  public onTxError: EventEmitter<TxError> = new EventEmitter<TxError>();
  public onImmutableCatalogue: EventEmitter<boolean> = new EventEmitter<boolean>();
  private _baseUrl:string = environment.baseUrl;

  public authService:AuthService = inject(AuthService);
  public walletDiscoveryService: WalletDiscoveryService = inject(WalletDiscoveryService);
  public router: Router = inject(Router);

  public get web3() : Web3{
    const web3 = this._web3();
    if(!web3) throw Error('No web3 instance found');
    return web3;
  }
  public get connectedWallet(): string | null{
    const user = this.authService.userLogin();
    return user ? user.username : null;
  }

  constructor(private http:HttpClient) { 
   this.immutableFactory = immutableFactory(this.web3);
    this.getCollectionsCatalogue().then(res => {
      this.collectionAddresses = res;
      this.onImmutableCatalogue.emit(true);
    })
  }
  

  public isAssetLocked(contract:string, isCustom: boolean, tokenId: number) : Promise<boolean>{
    return isCustom ? 
      this.getCustomCharactersContract(contract).methods.locked(tokenId).call() :
      this.getCollectionContract(contract).methods.locked(tokenId).call();
  }
  public isLockedUntil(contract:string, isCustom: boolean, tokenId: number) : Promise<number>{
    return isCustom ? 
      this.getCustomCharactersContract(contract).methods.lockedUntil(tokenId).call() :
      this.getCollectionContract(contract).methods.lockedUntil(tokenId).call();
  }

  public async recoverCharacter(contract:string, tokenId: number) : Promise<boolean>{
    if(!this.connectedWallet)
      throw new Error('No connected wallet found');

    let gameSession: any = GameSession(this.web3);
    
    if(!gameSession)
      throw new Error('Unable to load the Game Session contract');

    let recoveryFee = await gameSession.methods.recoveryFee().call();

    await gameSession.methods.recoveryPayment(contract, tokenId).send({from:this.connectedWallet, value: BigInt(recoveryFee)});

    let isCustomChar = await this.isCustomCharsContract(contract);

    return await this.isAssetLocked(contract, isCustomChar, tokenId);
  }

  public async startGame(collection:string, tokenId: number) : Promise<boolean>{
    
    if(!this.connectedWallet)
      throw new Error('No connected wallet found');

    let gameSession: any = GameSession(this.web3);
    
    if(!gameSession)
      throw new Error('Unable to load the Game Session contract');

    let entryFee = await gameSession.methods.entryFee().call();

    let isAllowedCollection = await gameSession.methods.allowedCollections(collection).call();

    if(!isAllowedCollection)
      throw new Error(`The character collection contract does not have the right game contract permissions`);
    
    await gameSession.methods.startGame(collection, tokenId as number).send({from: this.connectedWallet, value: BigInt(entryFee)});

    let session = await this.getPlayerSession(collection, tokenId);

    return session && checkAddresses(session.player, this.connectedWallet);
  }

  public async settleGame(collection: string, tokenId: number, outcome: number, signature: string) : Promise<boolean>{
    let gameSession: any = GameSession(this.web3);
    
    if(!gameSession)
      throw new Error('Unable to load the Game Session contract');

    await gameSession.methods.settle(collection, tokenId, outcome, signature).send({ from: this.connectedWallet });

    let session = await this.getPlayerSession(collection, tokenId);

    return session && session.player !== this.connectedWallet;
  }

  public async tryQuestRewardWithdraw() : Promise<any>{
    let gameSession:any = GameSession(this.web3);

    if(!gameSession)
      throw new Error('Unable to load the Game Session contract');
    
    return await gameSession.methods.withdraw().send({from: this.connectedWallet })
  }

  public async abandonGame(collection:string, tokenId: number) : Promise<boolean>{
    let gameSession: any = GameSession(this.web3);
  
    if(!gameSession) throw new Error('No game session contract found');

    let session = await this.getPlayerSession(collection, tokenId);

    if(session.startedAt === 0) throw new Error('Game session is already finished');

    await gameSession.methods.abandon(collection, tokenId as number).send({from: this.connectedWallet });

    session = await this.getPlayerSession(collection, tokenId);

    return session && session.startedAt === 0;
  }


  public async getPlayerSession(collection: string, tokenId: number) : Promise<PlayerGameSession>{
    try{
      let gameSession: any = GameSession(this.web3);

      let chainId: number = await this.authService.getConnectedChainId();

      let address: string = await gameSession._address;

      let sessionKey = await gameSession.methods.getKey(collection, tokenId).call({ from: this.connectedWallet });

      let session = await gameSession.methods.sessions(sessionKey).call();
      
      let playerSession: PlayerGameSession = {
        chainId: chainId,
        contract: address,
        player: session.player,
        wager: parseInt(session.wager),
        epoch: parseInt(session.epoch),
        startedAt: parseInt(session.startedAt)
      };

      return playerSession;
    }catch(error){
      throw new Error(`An error has occured while retrieving the PlayerGameSession for wallet:${this.connectedWallet}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  public getWordsContract(address:string | null = null) : any{
    return WordsCoin(this.web3, address);
  }
  public getCustomCharactersFactory(): any{
    return CustomCharsFactory(this.web3);
  }
  public async getCustomCharsFactoryOwner(): Promise<string>{
    return await this.getCustomCharactersFactory().methods.owner().call();
  }

  public getCustomCharactersContract(address: string) : any{
    return CustomChars(this.web3, address);
  }

  public getCollectionContract(address:string) : any{
    return Collection(this.web3, address);
  }

  public async getWordTokenDetails(address:string | null = null) : Promise<WordsToken | null>{
    const wordsContract = this.getWordsContract(address);

    if(!wordsContract)
      throw new Error(`No instance of WORDS token contract can be loaded for address: ${address}`);

    let symbol = await wordsContract.methods.symbol().call();
    let name = await wordsContract.methods.name().call();
    let decimals = await wordsContract.methods.decimals().call();

     return {
      tokenContract:wordsContract._address,
      symbol: symbol,
      name: name,
      multiplier: 1,
      decimals: decimals
    }
  }
  
  public async getCollectionWordsTokenDetail(collectionAddress: string, isCustomChars: boolean) : Promise<WordsToken | null>{
   
    let address = await this.getWordsTokenAddress(collectionAddress, isCustomChars);

    if(address === '0x0000000000000000000000000000000000000000')
      throw new Error(`WORDS token not enabled for collection: ${collectionAddress}`);

    let wordsDetail = await this.getWordTokenDetails(address);
    
    if(!wordsDetail)
      throw new Error(`No instance of WORDS token contract can be loaded for address: ${address}`);

    const charContract = isCustomChars ? this.getCustomCharactersContract(collectionAddress) : this.getCollectionContract(collectionAddress)

    let exchange = await charContract.methods.wordsExchangeRate().call();
    
    wordsDetail.multiplier = Number(exchange);
    
    return wordsDetail;
  }
  public async getCharacterWordsPrice(isCustom: boolean, collection:string, weiPrice: string) : Promise<Number>{
    const wordsValue = !isCustom ?
      await this.getCollectionContract(collection).methods.wordsPrice(weiPrice).call() :
      await this.getCustomCharactersContract(collection).methods.wordsPrice(weiPrice).call();
    const value =  Number(wordsValue);
    if(value.toString().toUpperCase() === 'NAN')
      throw new Error('Words Price from contract is not a number')
    return Number(wordsValue);
  }
  public getCoinContract(symbol:string) : any {
    switch(symbol.toUpperCase()){
      case('WORDS'):
        return WordsCoin(this.web3);
      default:break;
    }
    return 
  }
  public async isCustomCharsContract(address:string) : Promise<boolean>{
    try{
      if(address.length === 0) throw new Error('Invalid address (empty)');

      let immutableCols = await this.getCollectionsCatalogue();

      return !immutableCols.includes(address); 

    }catch(error){
      throw new Error(`An error has occured while retrieving the Immutable Collections to compare: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  public async getCollectionsCatalogue(): Promise<string[]>{
    return await this.immutableFactory.methods.getCatalogue().call();
  }
  public async getCustomCharsCatalogue() : Promise<CustomCharsCatalogue>{
    let cats = await this.getCustomCharactersFactory().methods.getCatalogue().call();
    let current = cats.slice(-1)[0];
    return await this.getCustomCharsSummary(current[0]);
  }
  public async getCustomCharsSummary(address: string): Promise<CustomCharsCatalogue>{
    let contract = this.getCustomCharactersContract(address);
    let name = await contract.methods.name().call();
    let symbol = await contract.methods.symbol().call();
    let weiPrice = await contract.methods.weiMintPrice().call();
    let summary: CustomCharsCatalogue = {
      contractAddress: address,
      name: name,
      symbol: symbol,
      weiMintPrice: BigInt(weiPrice)
    };
    return summary
  }
  public async getCollectionSummary(address: string): Promise<CollectionSummary>{
    let collection = await this.getCollectionContract(address);
    let owner = await collection.methods.owner().call();
    let tokenName = await collection.methods.name().call();
    let symbol = await collection.methods.symbol().call();
    let imagesCid = await collection.methods.modelsFolderCID().call();
    let metadataCid = await collection.methods.metadataFolderCID().call();
    let description = await collection.methods.collectionDescription().call();
    let name = await collection.methods.collectionName().call();
    let endpoint = await collection.methods.endpoint().call();
    let logoEndpoint = await collection.methods.logoEndpoint().call();
    let isLimited = await collection.methods.isLimited().call();
    let maxMints = await collection.methods.maxMints().call();
    let currentTokenId = await collection.methods.tokenId().call();
    let isOutOfStock = await collection.methods.isOutOfStock().call();
    let defaultWeiPrice = await collection.methods.defaultWeiPrice().call();
    let models = await collection.methods.models().call();
    let summary:CollectionSummary = {
      owner: owner,
      address: address,
      name: name,
      symbol: symbol,
      tokenName: tokenName,
      description: description,
      isFreeCollection: parseInt(defaultWeiPrice) > 0,
      isLimitedCollection: isLimited,
      isOutOfStock: isOutOfStock,
      maxMints: parseInt(maxMints),
      totalMints: parseInt(currentTokenId),
      models: models,
      modelsCid: imagesCid,
      metaCid: metadataCid,
      gateway:endpoint,
      logoImage: logoEndpoint
    }
    return summary;
  }  

  public async getEnabledTokens(collectionAddress:string, isCollectionContract: boolean) : Promise<string[]>{
    return isCollectionContract ?
      this.getCollectionContract(collectionAddress).methods.getEnabledTokens().call() :
      this.getCustomCharactersContract(collectionAddress).methods.enabledTokens().call();
  }

  public async getWordsTokenAddress(collectionAddress:string, isCollectionContract: boolean) : Promise<string>{
    return isCollectionContract ?
      this.getCollectionContract(collectionAddress).methods.wordsToken().call() :
      this.getCustomCharactersContract(collectionAddress).methods.wordsToken().call();
  }

  public async getTokenDetails(collectionAddress:string, tokenSymbol: string, isCollectionContract: boolean): Promise<TokenDetails>{
    let details = isCollectionContract ?
      await this.getCollectionContract(collectionAddress).methods.paymentTokens(tokenSymbol).call() :
      await this.getCustomCharactersContract(collectionAddress).methods.paymentTokens(tokenSymbol).call();
      let dto:TokenDetails = {
      tokenContract:details.tokenContract,
      multiplier: parseInt(details.multiplier),
      decimals: parseInt(details.decimals)
    };
    return dto;
  }

  public async getModelInfo(model:string, address:string): Promise<ModelInfo>{
    let data = await this.getCollectionContract(address).methods.modelInfo(model).call();
    let info: ModelInfo = {
      name: data.name,
      description: data.description,
      price: data.weiPrice,
      fileName: data.fileName,
      fileExtension: data.fileExtension,
      maxMints: parseInt(data.maxMints),
      mints: parseInt(data.mints),
      available: data.available
    }
    return info;
  }

  public getIpfsMetadata(metaUri:string) : Observable<any>{
    return this.http.get<any>(metaUri);
  }
  public decryptCharacterMetadata(cypher: string) : Observable<CharacterProfile>{
    return this.http.get<CharacterProfile>(`${this._baseUrl}/blockchain/character/decrypt/${cypher}`);
  }
  
  public async withTimeout<T>(timeout: number, promise: Promise<T | void>): Promise<T>{
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Promise timed out')), timeout));
    
      return await Promise.race([promise, timeoutPromise]) as Promise<T>;
  }

  public async getCharacterMetadata(metaUri: string): Promise<CharacterMetadata>{
    let metadata = await firstValueFrom(this.http.get<any>(replaceEndpoint(metaUri, 'IPFS', 'ALCHEMY')));
    let profile = await firstValueFrom(this.http.get<CharacterProfile>(`${this._baseUrl}/blockchain/character/decrypt/${metadata.encrypted_profile}`))
    let charMeta:CharacterMetadata = {
      name: metadata.name,
      description: metadata.description,
      image:metadata.image,
      profile: profile,
      attributes: metadata.attributtes
    };
    return charMeta;
  }

  public async etherMintCharacter(contractAddress:string, model: string, price:number, collectorAddress: string) : Promise<boolean>{
    try{
      let accounts = await this.authService.getConnectedAccounts();
      let weiPrice = Web3.utils.toWei(price.toString(), 'ether');
      await this.getCollectionContract(contractAddress).methods.etherMint(collectorAddress, model)
        .send({from: accounts[0], value: BigInt(weiPrice)})
        .on('receipt', (receipt:any) => {
          console.log('-- on etherMint receipt --', receipt);
          this.onPaymentReceipt.emit(receipt);
        })
        .on('error', (error:any, receipt:any) => {
          console.log('-- on ether collection mint error --', error, receipt);
          this.onPaymentError.emit({ error: error, receipt: receipt});
          throw new Error(`${error}`);
	      });
        return true;
    }
    catch(error){
      return false;
    }
  }

  public async wordsMintCharacter(contractAddress: string, model: string, collectorAddress: string,
                                wordsContract: string | null = null): Promise<boolean> {
  try {
    const [account] = await this.authService.getConnectedAccounts();
    const wordsDetail = await this.getWordTokenDetails(wordsContract);
    if (!wordsDetail) throw new Error(`No WORDS token found for address ${contractAddress}`);

    const chainId = await this.authService.getConnectedChainId();
    const collection = this.getCollectionContract(contractAddress);

    // Exact price in base units, computed by the contract itself
    const info = await collection.methods.modelInfo(model).call();
    const cost: bigint = await collection.methods.wordsPrice(info.weiPrice).call();

    const permit = await this.authService.signWordsPermit(
      contractAddress,          // spender = the collection
      cost.toString(),
      wordsDetail.tokenContract,
      chainId,
      3,
    );

    const receipt = await collection.methods
      .wordsMint(collectorAddress, model, permit.deadline, permit.v, permit.r, permit.s)
      .send({ from: account });

    this.onPaymentReceipt.emit(receipt);
    return true;
  } catch (error) {
    console.error('-- words mint error --', error);
    this.onPaymentError.emit({ error, receipt: null });
    return false;
  }
}

public async wordsPurchaseCharacter(contractAddress: string, wordsContract: string | null = null): Promise<any> {
  try {
    const [account] = await this.authService.getConnectedAccounts();
    const wordsDetail = await this.getWordTokenDetails(wordsContract);
    if (!wordsDetail) throw new Error(`No WORDS token found for address ${contractAddress}`);

    const chainId = await this.authService.getConnectedChainId();
    const collection = this.getCustomCharactersContract(contractAddress);

    // Exact price in base units, computed by the contract itself
    const collectionMintPrice = await collection.methods.weiMintPrice().call();
    if(Number(collectionMintPrice).toString().toUpperCase() === 'NAN')
      throw new Error(`Invalid WORDS mint price for collection ${contractAddress}`);
    const cost: bigint = await collection.methods.wordsPrice(collectionMintPrice).call();

    const permit = await this.authService.signWordsPermit(
      contractAddress,          // spender = the collection
      cost.toString(),
      wordsDetail.tokenContract,
      chainId,
      3,
    );

    const receipt = await collection.methods
      .wordsPurchase(permit.deadline, permit.v, permit.r, permit.s)
      .send({ from: account });

    return receipt;
  } catch (error) {
    console.error('-- words mint error --', error);
    throw new Error(`An error has occured while purchasing the character with WORDS ${error instanceof Error ? error.message : 'Unknown error'}`)
  }
}
  public async getWalletNFTs(address:string | null = null) : Promise<any>{
    
    const queriedAddress: string | null = address ?? this.connectedWallet;

    if(!queriedAddress) throw new Error('No address to query found');

    let addresses: string[] = await this.getCollectionsCatalogue();
    console.log('WALLET NFT >> COLLECTIONS', addresses);
    let customCollection = await this.getCustomCharsCatalogue();
    if(customCollection)
      addresses.push(customCollection.contractAddress);

    console.log('WALLET NFT >> CUSTOM COLS', customCollection);
    let walletNFTs: WalletNFT[] = [];
    for(let i = 0; i <addresses.length; i++){
      let colNFTs = await this.getWalletCollectionNFTs(queriedAddress, addresses[i]);
      if(colNFTs)
        walletNFTs = [...walletNFTs, ...colNFTs];
    }
    return walletNFTs;
  }

  public async hasAssets(address:string | null = null) : Promise<boolean>{
    const queriedAddress: string | null = address ?? this.connectedWallet;

    if(!queriedAddress) throw new Error('No address to query found');

    let addresses: string[] = await this.getCollectionsCatalogue();
    console.log('WALLET NFT >> COLLECTIONS', addresses);
    let customCollection = await this.getCustomCharsCatalogue();
    if(customCollection)
      addresses.push(customCollection.contractAddress);

    console.log('WALLET NFT >> CUSTOM COLS', customCollection);
    let checks: boolean[] = [];
    for(let i = 0; i <addresses.length; i++){
      let check = await this.hasCollectionAssets(queriedAddress, addresses[i]);
      checks.push(check);
    }
    return checks.some(x => x === true);
  }
  public async hasCollectionAssets(address:string, collectionAddress:string) : Promise<any>{
    return await firstValueFrom(this.http.get<any>(`${this._baseUrl}/blockchain/nfts/${address}/collection-address/${collectionAddress}`));
  }
  public async getWalletCollectionNFTs(address:string, collectionAddress:string, useCache: boolean = true) : Promise<any>{
    return await firstValueFrom(this.http.get<any>(`${this._baseUrl}/blockchain/wallet-nfts/${address}/collection-address/${collectionAddress}?useCache=${useCache}`));
  }

  public getWalletNFTsObservable(collectionAddress:string, address:string | null, useCache:boolean = true) : Observable<WalletNFT[]>{
    return this.http.get<any>(`${this._baseUrl}/blockchain/wallet-nfts/${address ?? this.connectedWallet}/collection-address/${collectionAddress}?useCache=${useCache}`);
  }

  public async getAccountCollectionNFTs(collectionAddress:string, useCache:boolean = true) : Promise<WalletNFT[]>{
    return await firstValueFrom(this.http.get<any>(`${this._baseUrl}/blockchain/wallet-nfts/${this.connectedWallet}/collection-address/${collectionAddress.toLocaleLowerCase()}?useCache=${useCache}`));
  }

  public decodeHexString(value: string) : string {
    return Web3.utils.hexToAscii(value);
  }

  public redeemCustomCharNFT(contract:string, metaUri: string, mintSignature: string){
    return this.getCustomCharactersContract(contract).methods.redeemNFT(metaUri, mintSignature).send({from: this.connectedWallet, gas:'7000000' })
  }
  public async getAvailableCharPurchases(contract: string) : Promise<number>{
    let purchases = await this.getCustomCharactersContract(contract).methods.availablePurchases().call({from: this.connectedWallet});
    return parseInt(purchases);
  }
}
