import { Injectable } from '@angular/core';
import { RandomWorldsCharacter } from 'src/app/core/interfaces/business/prompting.interface';
import { CharacterProfile } from 'src/app/core/interfaces/business/smart-contract.interface';

@Injectable({
  providedIn: 'root'
})
export class AssetsMappingService {

  constructor() { }

  public randomWorldsToCharacterProfile(character: RandomWorldsCharacter) : CharacterProfile{
    return {
      name:character.name,
      age: character.age,
      appereance: character.appereance,
      background: character.background,
      personality: character.personality,
      motivations: character.motivations,
      iconicMoment: character.iconicMoment,
      comment: character.comment,
      ambiences: character.ambiences ?? [],
      moods: character.moods ?? []
    };
  }
  public profileToRandomWorldsCharacter(character: CharacterProfile) : RandomWorldsCharacter{
    console.log('CHAR TO RW-CHAR', character);
    return {
      name:character.name,
      age: character.age,
      appereance: character.appereance,
      background: character.background,
      personality: character.personality,
      motivations: character.motivations,
      iconicMoment: character.iconicMoment,
      comment: character.comment,
      ambiences: character.ambiences ?? [],
      moods: character.moods ?? []
    };
  }
  public rawTrait(type:string, value:any) : any{
    return { trait_type: type, value: value}
  }
}
