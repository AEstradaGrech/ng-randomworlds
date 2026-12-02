export interface DecryptedMetadataRequest{
    contract:string,
    metaUri:string
}

export interface PlayerGameSession{
    chainId: number,
    contract: string,
    player: string,
    wager: number,
    epoch: number,
    startedAt: number
}

export interface TxError{
    error:any,
    receipt?:any
}

export interface AppContract{
    name:string,
    owner:string,
    type:string, //Factory | Collection | Game | Traits | Coin
    address:string,
    description:string,
    logo:string,
    symbol?:string,
}