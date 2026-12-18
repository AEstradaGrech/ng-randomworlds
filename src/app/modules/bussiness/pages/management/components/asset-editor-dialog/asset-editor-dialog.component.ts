import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { AfterViewInit, Component, computed, DestroyRef, ElementRef, inject, OnInit, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';
import { MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { DomSanitizer } from '@angular/platform-browser';
import { finalize } from 'rxjs';
import { RandomWorldsCharacter } from 'src/app/core/interfaces/business/prompting.interface';
import { CatalogueModel, CharacterProfile } from 'src/app/core/interfaces/business/smart-contract.interface';
import { ECharRarity } from 'src/app/modules/bussiness/models/enums';
import { AssetsMappingService } from 'src/app/modules/bussiness/services/assets-mapping.service';
import { ImagesService } from 'src/app/modules/bussiness/services/images.service';
import { QuestsService } from 'src/app/modules/bussiness/services/quests.service';
import { raritySet } from 'src/app/modules/bussiness/validators/char-rarity-set.validator';
import { BaseComponent } from 'src/app/modules/shared/components/base.component';
import { ESnackAlertType } from 'src/app/modules/shared/models/common-enums';
import { GenerateImageRequest, GenerateImageResponse, ProviderSettingsDto } from 'src/app/modules/shared/models/images.interfaces';

@Component({
  selector: 'app-asset-editor-dialog',
  templateUrl: './asset-editor-dialog.component.html',
  styleUrl: './asset-editor-dialog.component.scss'
})
export class AssetEditorDialogComponent extends BaseComponent implements OnInit, AfterViewInit {
  ngAfterViewInit(): void {
    // if(this.form){
    //   this.form.controls["rarity"].setValue('UNSET');
    //   this.form.get('rarity')!.markAsTouched({ onlySelf: true });
    //   this.form.get('rarity')!.markAsDirty({ onlySelf: true });
    // }
  }
  data = inject(MAT_DIALOG_DATA);
  @ViewChild('displaybox') displaybox!: ElementRef<HTMLTextAreaElement>;
  @ViewChild('imagepromptbox') imagepromptbox!: ElementRef<HTMLTextAreaElement>;
  @ViewChild('charsPaginator') charsPaginator!: MatPaginator;
  @ViewChild('imagepromptPaginator') imagepromptPaginator!: MatPaginator;
  rarities: string[] = [...Object.keys(ECharRarity)]
  isLoading: boolean = false;
  isEnhancing: boolean = false;
  isGeneratingImage: boolean = false;
  showSettings: boolean = true;
  currentImage = signal<GenerateImageResponse | null>(null);
  currentProfile = signal<RandomWorldsCharacter | null>(null);
  imagePrompts = signal<string[]>([]);
  diffusionSettings!: ProviderSettingsDto;
  separatorKeysCodes: number[] = [ENTER, COMMA];
  availableAmbiences:string[] = [];
  selectedAmbiences:string[] = [];
  availableMoods:string[] = [];
  selectedMoods:string[] = [];
  form!: FormGroup;
  private _sanitizer: DomSanitizer = inject(DomSanitizer);
  private _destroyRef: DestroyRef = inject(DestroyRef);
  private _currentImageUrl:string = '';
  private _dialogRef: MatDialogRef<AssetEditorDialogComponent> = inject(MatDialogRef<AssetEditorDialogComponent>);
  private _formBuilder: FormBuilder = inject(FormBuilder);
  private _imagesService: ImagesService = inject(ImagesService);
  private _charactersService: QuestsService = inject(QuestsService);
  private _mapper: AssetsMappingService = inject(AssetsMappingService);
  private _asset!: CatalogueModel
  public get charImageUrl(): string{
    return this._currentImageUrl;
  }
  public get isUnedited(): boolean{
    return this.form.pristine && this.availableAmbiences.length === 0 && this.availableMoods.length === 0;
  }
  public get isRarityUnset() : boolean{
    return this.form && this.form.controls["rarity"].value === 'UNSET' ? true : false;
  }
  imageUrl = computed(() => {
      console.log('-on image computed --');
      let currentImg: GenerateImageResponse | null = this.currentImage();
      
      if(currentImg){
        let b64:string = currentImg.base64;
        return this._sanitizer.bypassSecurityTrustResourceUrl(`data:image/png;base64,${b64}`);
      }
      else {
        return this._currentImageUrl;
      }
    });

    imagePromptsPage = computed(() => Math.max(this.imagePrompts().length -1, 0));
    profileImagesCount = computed(() => {
      let profile: RandomWorldsCharacter | null = this.currentProfile();
      if(profile && this.currentImage()){
        return this.characterImages.get(profile)?.length ?? 0;
      }
      else return 0;
    });
    characterPrompts: Map<RandomWorldsCharacter, string[]> = new Map<RandomWorldsCharacter, string[]>();
    characterImages: Map<RandomWorldsCharacter, GenerateImageResponse[]> = new Map<RandomWorldsCharacter, GenerateImageResponse[]>();
  
  ngOnInit(): void {
    let model = this.data.model;
    if(!model){
      this._dialogRef.close({
        success: false,
        message: 'No Character model found to edit'
      });
    }
    this._asset = model;
    this.undoChanges();
  }
  onShowSettings(){
    this.showSettings = true;
  }
  onHideSettings(){
    this.showSettings = false;
  }

  public onSkipImage(dir:string){
    let profile:RandomWorldsCharacter | null = this.currentProfile();
    let currentImage: GenerateImageResponse | null = this.currentImage();
    if(profile){
      let profileImages: GenerateImageResponse[] = this.characterImages.get(profile) ?? [];
      if(profileImages.length == 0) return;
      if(!currentImage){
        this.currentImage.set(profileImages[0]);
        return;
      }
      let idx = profileImages.indexOf(currentImage);
      switch(dir){
        case('left'):
          if(idx > 0)
            this.currentImage.set(profileImages[idx -1]);
          break;
        case('right'):
            if(idx + 1 < profileImages.length)
              this.currentImage.set(profileImages[idx +1]);
          break;
        default:break;
      }
    }
  }
  onEnhanceImagePromptClick(){
    const profile:RandomWorldsCharacter|null = this.currentProfile();
    if(profile){
      this.isLoading = true;
      this.isEnhancing = true;
      this._charactersService.generateCharacterImagePrompt(profile)
        .pipe(
          finalize(() => {this.isLoading = false; this.isEnhancing = false}),
          takeUntilDestroyed(this._destroyRef)
      ).subscribe({ 
        next: res => {
          this.characterPrompts.get(profile)?.push(res.content);
          console.log(this.characterPrompts.get(profile));
          this.imagePrompts.update(v => [...this.characterPrompts.get(profile) ?? []]);
          this.imagepromptbox.nativeElement.value = res.content;
        },
        error: error => this._notificationsService.push(`An error has occured while generating the enhanced image prompt >> ${error.message}`)
      });
    }
  }
  removeAmbience(item:string){
    if(this.selectedAmbiences.includes(item))
      this.selectedAmbiences = this.selectedAmbiences.filter(x => x !== item);
    if(!this.availableAmbiences.includes(item))
      this.availableAmbiences.push(item);
  }
  removeMood(item: string){
    if(this.selectedMoods.includes(item))
      this.selectedMoods = this.selectedMoods.filter(x => x !== item);
    if(!this.availableMoods.includes(item))
      this.availableMoods.push(item);
  }
    ambienceSelected(event: MatAutocompleteSelectedEvent): void {
      this.selectedAmbiences.push(event.option.viewValue);
      this.availableAmbiences = this.availableAmbiences.filter(x => x !== event.option.viewValue)
      
      //this.form.controls['ambience'].setValue(null);
    }
      moodSelected(event: MatAutocompleteSelectedEvent): void {
      this.selectedMoods.push(event.option.viewValue);
      this.availableMoods = this.availableMoods.filter(x => x !== event.option.viewValue)
      //this.moodsInput.nativeElement.value = '';
    }
  onImagePromptPageChange(event:PageEvent){
    if(event.pageIndex >= this.imagePrompts().length) return;
    let prompt = this.imagePrompts()[event.pageIndex];
    
    this.imagepromptbox.nativeElement.value = prompt;
  }
  onGenerateImageClick(){
    const profile: RandomWorldsCharacter | null = this.currentProfile();
    if(profile){
      this.isLoading = true;
      this.isGeneratingImage = true;
      let req: GenerateImageRequest = {
        name:'chartest',
        diffuser_name: this.diffusionSettings.current_integration_settings.current_model ?? '',
        tag: '',
        prompt: `Hand draw illustration. ${profile.ambiences}, ${profile.moods}. Image Description: ${this.imagepromptbox.nativeElement.value}`,
        height: 800,
        width: 512,
        guidance: 5.5,
        num_gen: 1,
        inference_steps: 3,
        seed: null,
        db_save: false,
        file_save: true,
        cache_diffusion_pipe: true
      }
      this._imagesService.generate(this.diffusionSettings.current_integration_settings.name, req)
        .pipe(
          finalize(() => { this.isGeneratingImage = false; this.isLoading = false;}),
          takeUntilDestroyed(this._destroyRef)
        ).subscribe({
          next: res => {
            if(res.length > 0){
              this.currentImage.set(res[0]);
              if(this.characterImages.has(profile))
                this.characterImages.get(profile)?.push(res[0]);

              else this.characterImages.set(profile,res);
            }
          },
          error: error =>  this._notificationsService.openSnack(ESnackAlertType.ERROR, `An error has occured while generating the NFT image >> ${error.message}`)
      })
    }
    else this._notificationsService.openSnack(ESnackAlertType.WARN, 'No character profile has been generated');
  }
  public onNewAssetAccepted(){
    console.log('-- ON ASSET EDITED --');
    this.showSettings = false;
    setTimeout(() => {
      this._submitEditedProfile();
    }, 1000);
    
  }
  public onSettingsHidden() {
    this._renderCurrentProfile();
  }
  public onRaritySelected(rarity:MatAutocompleteSelectedEvent){
    this.form.controls["rarity"].setValue(rarity.option.value);
  }
  public undoChanges(){
    if(!this._asset.metadata?.profile) return;
    this.currentProfile.set(this._mapper.profileToRandomWorldsCharacter(this._asset.metadata.profile));
    
    this._currentImageUrl = this._asset.imageEndpoint;
    const profile = this.currentProfile();
    if(profile){  
      this.characterPrompts.set(profile, [profile.iconicMoment]);
      let currentRarity = this._asset.metadata.attributes.find(att => att.trait_type === 'rarity')
      this.form = this._formBuilder.group({
        name: new FormControl(this._asset.name, [Validators.required, Validators.maxLength(40), Validators.minLength(1)]),
        age: new FormControl(profile.age,[Validators.required, Validators.maxLength(40), Validators.minLength(1)]),
        price: new FormControl(this._asset.price,[Validators.required, Validators.min(0.0)]),
        maxMints: new FormControl(1,[Validators.required, Validators.min(1)]),
        rarity: new FormControl( currentRarity.value ?? 'UNSET',[Validators.required, Validators.maxLength(10), raritySet()]),
      });
      this.form.get('rarity')!.markAsTouched({ onlySelf: true });
      this.form.get('rarity')!.markAsDirty({ onlySelf: true });
      this.selectedAmbiences = profile.ambiences ?? [];
      this.selectedMoods = profile.moods ?? [];
      this._renderCurrentProfile();
    }
    else{
      this._dialogRef.close({
        success: false,
        message: 'An error has occured while mapping the character profile'
      });
    }
  }
  private _submitEditedProfile(){
    const profile = this.currentProfile();
    if(profile && this.charImageUrl){
      if(this.selectedAmbiences.length === 0){
         this._notificationsService.openSnack(ESnackAlertType.WARN, 'No Selected Ambiences present');
         this.showSettings = true;
         return;
      }
      if(this.selectedMoods.length === 0){
         this._notificationsService.openSnack(ESnackAlertType.WARN, 'No Selected Moods present');
         this.showSettings = true;
         return;
      }

      this._asset.name = this.form.controls['name'].value;
      this._asset.price = this.form.controls['price'].value;
      this._asset.maxMints = this.form.controls['maxMints'].value;
      if(this._asset.metadata){
        this._asset.metadata.name = this._asset.name;
        this._asset.imageEndpoint = this.charImageUrl;
        this._asset.metadata.image = this.charImageUrl;
        this._asset.metadata.attributes = [...this._asset.metadata.attributes.filter(a => a.trait_type !== 'rarity'), this._mapper.rawTrait('rarity', this.form.controls['rarity'].value)];
        this._asset.metadata.profile = this._mapper.randomWorldsToCharacterProfile(this._submittedProfile(profile));
      }
      this._dialogRef.close({
        success: true,
        asset: this._asset,
        message: 'On New Asset edited'
      })
    }
  }
  private _renderCurrentProfile(){
    let profile = this.currentProfile();
    if(profile){
      this.imagePrompts.set(this.characterPrompts.get(profile) ?? []);
      if(this.imagepromptPaginator)
        this.imagepromptPaginator.firstPage();
      if(this.imagepromptbox)
        this.imagepromptbox.nativeElement.value = this.imagePrompts()[0];
      if(this.displaybox)
        this.displaybox.nativeElement.value = this._renderCharacterProfile(profile);
    } 
  }
  private _renderCharacterProfile(profile: RandomWorldsCharacter | null){
    if(!profile) return '';
    let text = ''
    let exclusions: string[] = ['id', '_id', 'moods', 'ambiences'];
    Object.keys(profile).forEach((k:any) => {
      if(!exclusions.includes(k)){
        let key = k.toUpperCase();
        if(k.toUpperCase() === 'ICONICMOMENT')
          key = 'ICONIC MOMENT';
        text += `\n\n> ${key}: ${Object(profile)[k]}`;
      }
    })
    return text.trim()
  }

  private _submittedProfile(profile: RandomWorldsCharacter): RandomWorldsCharacter{
    profile.name = this.form.controls["name"].value.trim();
    profile.age = this.form.controls["age"].value.trim();
    profile.ambiences = this.selectedAmbiences;
    profile.moods = this.selectedMoods;
    let splits = this.displaybox.nativeElement.value.split('>');
    let exclusions: string[] = ['ICONIC MOMENT', 'MOODS', 'AMBIENCES', 'NAME', 'AGE'];
    splits.forEach(prop => {
      if(!exclusions.includes(prop)){
        let propSplit = prop.split(':');
        this._updateProfileValue(propSplit[0], propSplit[1], profile);
      }
    })
    return profile;
  }

  private _updateProfileValue(key: string, value:string, profile:RandomWorldsCharacter){
    switch(key){
      case('APPEREANCE'):
        profile.appereance = value;
      break;
      case('BACKGROUND'):
        profile.background = value;
      break;  
      case('MOTIVATIONS'):
        profile.motivations = value;
      break;
      case('COMMENT'):
        profile.comment = value;
      break;
      case('PERSONALITY'):
        profile.personality = value;
    }
  }

}
