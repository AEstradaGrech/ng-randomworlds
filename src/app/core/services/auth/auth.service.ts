import { computed, DestroyRef, effect, inject, Injectable, NgZone, PLATFORM_ID, signal } from '@angular/core';

import { defer, firstValueFrom, Subject } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { WINDOW } from '../../constants/window';
import { EIP1193Provider, EIP712Permit, LoginSignRequest, SessionDto, UserLogin } from '../../interfaces/auth/credentials.interface';
import { WalletDiscoveryService } from 'src/app/modules/shared/services/wallet-discovery.service';
import Web3 from 'web3';
import { Router } from '@angular/router';
import { GameData } from 'src/app/modules/shared/models/common-interfaces';
import { environment } from 'src/environments/environment';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isPlatformBrowser } from '@angular/common';
import WordsCoin from '../../scripts/wordsCoin';


@Injectable({
  providedIn: 'root'
})
export class AuthService {

  constructor(private http:HttpClient) { 
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    effect((onCleanup) => {
      const exp = this.expiresAt();
      if (!exp) return; 

      const now = Date.now();
      const warnTimer = setTimeout(() => {
        this.sessionExpiring.set(true)
        this.onSessionTimeoutWarn.next(true);
      }, Math.max(0, exp - now - this.WARN_BEFORE_MS));
      const endTimer = setTimeout(() => this._onSessionExpired(), Math.max(0, exp - now));

      onCleanup(() => {
        clearTimeout(warnTimer);
        clearTimeout(endTimer);
      });
  });
    const loggedUser = this.userLogin();
    if(loggedUser){
      const providerDetail = this.walletDiscovery.getProvider(loggedUser.provider);
      if(providerDetail)
        this._watch(providerDetail.provider);
    }

  }

  public onSessionTimeoutWarn: Subject<boolean> = new Subject<boolean>();
  public onAccountChange: Subject<string> = new Subject<string>(); 
  public userLogin = signal<UserLogin | null>(this._readStoredLogin());
  public currentProvider = computed<EIP1193Provider | null>(() => {
    const userLogin: UserLogin | null = this.userLogin();
    if(userLogin){
      const providerDetail = this.walletDiscovery.getProvider(userLogin.provider);
      return providerDetail ? providerDetail.provider : null;
    }
    return null;
  })

  private readonly _window = inject(WINDOW);
  private readonly walletDiscovery = inject(WalletDiscoveryService);
  private _router: Router = inject(Router);
  private _zone: NgZone = inject(NgZone);
  private _destroyRef = inject(DestroyRef);
  private _watched: EIP1193Provider | null = null;
  readonly expiresAt = signal<number | null>(null);   
  readonly sessionExpiring = signal(false);           
  private readonly WARN_BEFORE_MS = 3 * 60_000;       
  
  public get expireTimeout(): number{
    return this.WARN_BEFORE_MS;
  }
  public async loginWith(provider: string): Promise<boolean>{
    if(!this._window) return false;
    const providerDetail = this.walletDiscovery.getProvider(provider);
    if(providerDetail){
      const web3 = new Web3(providerDetail.provider);
      const [address] = await web3.eth.requestAccounts();
      if (!address) return false;
      // At this point the user has connected his wallet but 
      // the login is not signed (not verified, no JWT, no expiration)
      // Setting the user login updates the 'currentProvider' computed signal
      // which is required to get the 'currentChainId', which is required to
      // sign the login and generate the JWT
      this._storeUserLogin(address, provider);
      if(await this.sign(address))
        return await this.loadSession();
      // if the backend signing fails, the login is deleted and 
      // the loginWith method returns false
      else localStorage.removeItem('user-login');
    }
    return false;
  } 

  public async sign(address: string) : Promise<boolean>{
    try{
      const creds: UserLogin | null = this._readStoredLogin();
      if(!creds) return false;
      const web3 = this._web3FromProvider();
      const chainId = await this.getConnectedChainId();
      const siweAddress = web3.utils.toChecksumAddress(address);
      const { nonce } = await firstValueFrom(this.http.get<{ nonce: string }>(`${environment.baseUrl}/auth/nonce/${siweAddress}`));
      const verifyRequest: LoginSignRequest = {
        domain: environment.domain,
        address:siweAddress,
        chainId: chainId,
        nonce: nonce,
        issuedAt: new Date().toISOString(),
        message:'',
        signature: ''
      }
      const siweMessage = this._buildSiweMessage(verifyRequest);
      verifyRequest.message = siweMessage;
      // trigger provider popup to sign
      verifyRequest.signature = await web3.eth.personal.sign(siweMessage, siweAddress, '');
      const recoveredAddress = await firstValueFrom(this.http.post(`${environment.baseUrl}/auth/verify`, verifyRequest));
      console.log('signed addres', creds.username);
      return recoveredAddress && recoveredAddress === siweAddress;
    }catch(error){
      throw new Error(`An error has occured while verifying the login: ${error}`);
    }
  }

  public logout(provider:string | null = null){
    const loginData = localStorage.getItem('user-login');
    if(loginData){
      const creds: UserLogin | null = JSON.parse(loginData);
      if(creds)
        this._revokeWalletPermission(creds.provider);
    }
    if(provider)
      this._revokeWalletPermission(provider);
    localStorage.removeItem('user-login');
    localStorage.removeItem('game-data');
    this.userLogin.set(null);
    this.expiresAt.set(null);
  }

  public async getConnectedAccounts() : Promise<string[]>{
    return !this._watched ? [] :  await new Web3(this._watched).eth.getAccounts();
  }

  public async getConnectedChainId() : Promise<number>{
    const web3 = this._web3FromProvider();
    return Number(await web3.eth.net.getId());
  }

  public async loadSession(): Promise<boolean> {
    try {
      const session = await firstValueFrom(
        this.http.get<SessionDto>(`${environment.baseUrl}/auth/session`));
      this.expiresAt.set(Date.now() + session.expires_in * 1000);
      this.sessionExpiring.set(false);
      return true;
    } catch {
      this.logout();
      return false;
    }
  }

  public async refreshSession(): Promise<boolean> {
    const address = this.userLogin()?.username;
    if (!address) return false;
    // Nueva firma SIWE → el backend pone una cookie nueva → pedimos la nueva caducidad
    return (await this.sign(address)) && (await this.loadSession());
  }

  private _onSessionExpired(): void {
    this.logout();
    void this._router.navigateByUrl('/auth/login');
  }
  // arrow function for removeListener 
  private readonly _onAccountsChanged = (accounts: string[]) => {
    this._zone.run(() => {
      const current = this.userLogin();
      if(!current || !accounts.length){
        void this._router.navigateByUrl('/auth/login');
        return;
      }

      if (accounts[0].toLowerCase() === current.username.toLowerCase()) return;
      this._storeUserLogin(accounts[0], current.provider);
      defer(() => this.sign(accounts[0]))
        .pipe(takeUntilDestroyed(this._destroyRef))
        .subscribe({
          next: res => {
            current.username = accounts[0];
            this.userLogin.set(current);
            localStorage.setItem('user-login', JSON.stringify(current));
            let data: GameData ={
              username: current.username,
              gameType:'',
              gameStatus: "READY",
              charname:'',
              selectedCharacter:undefined,
              character:undefined,
              isRandomCharacter:false,
              gameSessionId:'',
              userPreferences:undefined,
              intro:"",
              currentBlock:0,
              isLocked: false
            };
            localStorage.setItem('game-data', JSON.stringify(data));
            this.onAccountChange.next(accounts[0]);
          }, 
          error: error => this.logout()
        });
    });
  };

  private _watch(provider: EIP1193Provider): void {
    if (this._watched && this._watched === provider) return;
    this._unwatch();
    provider.on('accountsChanged', this._onAccountsChanged);
    this._watched = provider;
  }

  private _unwatch(): void {
    this._watched?.removeListener('accountsChanged', this._onAccountsChanged);
    this._watched = null;
  }

  private async _revokeWalletPermission(providerName: string){
    try{
      const providerDetail = this.walletDiscovery.getProvider(providerName);
      if(providerDetail){
          await providerDetail.provider.request({
          method: 'wallet_revokePermissions',
          params: [{ eth_accounts: {} }],
        });
      }
    }catch(error){
      console.log('revoke wallet permissions error', error);
    }
  }

  //Gets a web3 instance for the current (loged) provider
  private _web3FromProvider() : Web3{
    const provider = this.currentProvider();
    if(!provider)
      throw new Error('No connected provider found');
    return new Web3(provider);
  }

  private _storeUserLogin(wallet:string, provider:string){
    let creds: UserLogin = {
      provider: provider,
      username: wallet
    }
    localStorage.setItem('user-login', JSON.stringify(creds));
    this.userLogin.set(creds);
  }

  private _readStoredLogin(): UserLogin | null {
    try {
      return JSON.parse(localStorage.getItem('user-login') ?? 'null');
    } catch {
      return null;
    }
  }

  // EIP-191
  private _buildSiweMessage(data: LoginSignRequest): string {
    return [
      `${location.host} wants you to sign in with your Ethereum account:`,
      data.address,
      '',
      'Sign in to RandomWorlds.',
      '',
      `URI: ${location.origin}`,
      'Version: 1',
      `Chain ID: ${data.chainId}`,
      `Nonce: ${data.nonce}`,
      `Issued At: ${data.issuedAt}`,
    ].join('\n');
  }

 public async signWordsPermit(collection: string, amount: string, wordsAddress: string, chainId: number, expirationMins: number = 1) : Promise<EIP712Permit>{
    const creds = this._readStoredLogin();
    if (!creds) throw new Error('No user credentials found');
    const provider = this.currentProvider();
    if (!provider) throw new Error('No current web3 provider found');

    const web3 = this._web3FromProvider();
    const owner = web3.utils.toChecksumAddress(creds.username);
    const words: any = WordsCoin(web3, wordsAddress);

    const nonce: bigint = await words.methods.nonces(owner).call();
    const name: string = await words.methods.name().call();
    const validFor = expirationMins > 0 ? expirationMins : 1;
    const deadline = Math.floor(Date.now() / 1000) + validFor * 60;
    const typedData = {
      types: {
        EIP712Domain: [
          { name: 'name', type: 'string' }, { name: 'version', type: 'string' },
          { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' },
        ],
        Permit: [
          { name: 'owner', type: 'address' }, { name: 'spender', type: 'address' },
          { name: 'value', type: 'uint256' }, { name: 'nonce', type: 'uint256' },
          { name: 'deadline', type: 'uint256' },
        ],
      },
      primaryType: 'Permit',
      domain: { name, version: '1', chainId, verifyingContract: wordsAddress },
      message: { owner, spender: collection, value: amount, nonce: nonce.toString(), deadline },
    };

    // EIP-712 signature (not personal_sign)
    const signature = await provider.request({
      method: 'eth_signTypedData_v4',
      params: [owner, JSON.stringify(typedData)],
    }) as string;
    console.log('PERMIT SIGNATURE', signature);
    return {
      deadline: deadline,
      r: signature.slice(0, 66),
      s: '0x' + signature.slice(66, 130),
      v: parseInt(signature.slice(130, 132), 16),
    };
  }
}
