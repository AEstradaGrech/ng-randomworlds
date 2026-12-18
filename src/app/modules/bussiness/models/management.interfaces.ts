import { RandomWorldsCharacter } from "src/app/core/interfaces/business/prompting.interface"

export interface CollectionExportItem{
    name:string
    description:string,
    price: number,
    maxMints:number,
    rarity:string,
    imgName: string,
}

export interface CollectionExportZip{
    items: CollectionExportItem[],
    images: string[],
    profiles: RandomWorldsCharacter[]
}