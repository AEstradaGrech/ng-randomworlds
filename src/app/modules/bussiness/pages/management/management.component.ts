import { Component, computed, DestroyRef, EventEmitter, inject, OnInit, signal } from '@angular/core';
import { SmartContractsService } from '../../services/smart-contracts.service';
import { CharacterCreatorDialogComponent } from '../assets-view/components/character-creator-dialog/character-creator-dialog.component';
import { EAppButtons, ESnackAlertType } from 'src/app/modules/shared/models/common-enums';
import { BaseComponent } from 'src/app/modules/shared/components/base.component';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { ImagesService } from '../../services/images.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProviderSettingsDto } from 'src/app/modules/shared/models/images.interfaces';
import { CharCreatorResult, NewCollection } from 'src/app/core/interfaces/business/prompting.interface';
import { NewCollectionDialogComponent } from './components/new-collection-dialog/new-collection-dialog.component';
import { CatalogueModel, CharacterMetadata } from 'src/app/core/interfaces/business/smart-contract.interface';
import { AssetsMappingService } from '../../services/assets-mapping.service';
import { CHAR_DETAIL_DIALOG_SIZE, CharDetailDialogComponent } from '../char-detail-dialog/char-detail-dialog.component';
import { AssetCardButtonState, NftCardClickAction } from 'src/app/modules/shared/models/common-interfaces';
import { AssetEditorDialogComponent } from './components/asset-editor-dialog/asset-editor-dialog.component';
import { managementNftCardButtons } from 'src/app/core/constants/configs/nft-card';
import { CollectionExportItem, CollectionExportZip } from '../../models/management.interfaces';
import JSZip from 'jszip';
import { ExportService } from 'src/app/modules/shared/services/export.service';
import { ZipFolder } from 'src/app/modules/shared/models/export-service.models';

@Component({
  selector: 'app-management',
  templateUrl: './management.component.html',
  styleUrl: './management.component.scss'
})
export class ManagementComponent extends BaseComponent implements OnInit {
  private readonly _base64Prefix = 'data:image/png;base64,';
  public nftCardButtonsConfig = managementNftCardButtons;
  public selectedMode = signal<string>('manage-contracts');
  public visualization = signal<string>('vertical');
  public isLoading = signal<boolean>(false);
  public newCollectionData = signal<NewCollection | null>(null);
  public newAssets = signal<CatalogueModel[]>([]);
  public selectedAssets = signal<CatalogueModel[]>([]);
  public onCardBtnChange: EventEmitter<AssetCardButtonState> = new EventEmitter<AssetCardButtonState>();
  public canSaveCollection = computed(() => {
    return this.selectedAssets().length > 0 && this.selectedAssets().filter(asset => !this.canSaveAsset(asset)).length === 0;
  })
  public canSwitchVisualization = computed<boolean>(() => {
    if(this.selectedMode() === 'create-collection') return this.newAssets().length > 4;

    return false;
  })
  private _smartContractsService: SmartContractsService = inject(SmartContractsService);
  private _imagesService: ImagesService = inject(ImagesService);
  private _mapper: AssetsMappingService = inject(AssetsMappingService);
  private _exportService: ExportService = inject(ExportService);
  private _dialog = inject(MatDialog);
  private _destroyRef = inject(DestroyRef);

  public diffusionSettings = signal<ProviderSettingsDto | null>(null);
  ngOnInit(): void {
    // getFactoryCollections
    // getCurrentCharsContract
    // getGameSession

    this._imagesService.getProviderSettings().pipe(
      takeUntilDestroyed(this._destroyRef)
    )
    .subscribe({
      next: settings =>{
        this.diffusionSettings.set(settings);
      },
      error: error => this._notificationsService.openSnack(ESnackAlertType.WARN, `Unable to load image diffusion service. Create collections not available. Error: ${error.message}`)
    })
  }

  public canSaveAsset(asset: CatalogueModel) : boolean{
    if(!asset.metadata) return false;
    const rarityAtt = asset.metadata.attributes.find(att => att["trait_type"] === 'rarity');
    if(!rarityAtt) return false;

    return rarityAtt["value"] && rarityAtt["value"].toUpperCase() !== 'UNSET';
  }

  public switchVisualization(){
    this.visualization() === 'horizontal' ? this.visualization.set('vertical') : this.visualization.set('horizontal');
  }
  public onModeSelected(mode:string){
    this.selectedMode.set(mode);
  }
  public onSaveCollection(){
    // if this.newCollectionData() && this.selectedAssets().len > 0 && this.selectedAssets().all(a => isValid(asset))
    // next: clear data -> newAssets = newAssets - selectedAssets (para otra coleccion si se quiere)
  }

  public onCollectionEdit(){
    if(!this.newCollectionData()) return;
    this._dialog.open(NewCollectionDialogComponent, {
          data:{ currentCollection:this.newCollectionData()},
          panelClass: ['char-creator-dialog-box']
        })
      .afterClosed()
      .subscribe((result: NewCollection) => {
        if(!result) return; 
        if(this.newCollectionData()?.imageB64 !== result.imageB64){
          this.newAssets().forEach(a => a.logoUrl = `url(${this._base64Prefix}${result.imageB64})`)
        }
        this.newCollectionData.set(result);
      })
  }

  private _nameToImageName(name:string): string {
    return `${name.replaceAll(' ', '_')}.png`;
  }
  private _getExportZipData(){
    const collectionData = this.newCollectionData();
    if(!collectionData) return;
    const assets = this.selectedAssets();
    const items: CollectionExportItem[] = [{
      name: collectionData.symbol ? `${collectionData.name}-${collectionData.symbol}` : collectionData.name,
      description: collectionData.description,
      rarity: 'UNSET',
      price: collectionData.price,
      imgName: this._nameToImageName(collectionData.name),
      maxMints: collectionData.maxMints
    }];
    const zipModel: CollectionExportZip = {
      items: items,
      images: [collectionData.imageB64],
      profiles: []
    }
    assets.forEach(asset => {
      if(asset.metadata && asset.metadata.profile){
        let rarity = asset.metadata.attributes.find(x => x.trait_type === 'rarity')
        if(rarity){
          let profile = asset.metadata?.profile;
          items.push({
            name: profile.name,
            description: profile.comment,
            maxMints: asset.maxMints,
            imgName: this._nameToImageName(profile.name),
            price: asset.price,
            rarity: rarity.value
          })
          zipModel.images.push(asset.imageEndpoint.replace(this._base64Prefix,''));
          zipModel.profiles.push(profile)
        }
      }
    });
    return zipModel;
  }
  public onCreateCollectionClick(){
    const zipData = this._getExportZipData();
    if(!zipData) return;
    if(zipData.items.length !== zipData.images.length) return;
    const zipModel = new ZipFolder(zipData.items[0].name.replaceAll(' ', '_'));
    zipModel
      .addFile('collection_data', JSON.stringify(zipData.items), 'json')
      .addFile('characters', JSON.stringify(zipData.profiles), 'json');
    const modelsFolder: ZipFolder = zipModel.addFolder(new ZipFolder('models'));
    for(let i = 0; i< zipData.items.length; i ++){
      modelsFolder.addImage(zipData.items[i].imgName, zipData.images[i]);
    }
    this._exportService.saveAsZipObservable(zipModel).pipe(
      takeUntilDestroyed(this._destroyRef)
    ).subscribe({
      next: res => {
        if(res) 
          this._notificationsService.push('Zip downloaded!')
      },
      error: error => this._notificationsService.openSnack(ESnackAlertType.ERROR, error.message) 
    });
  }
  public onCreateCharacterClick(){
    if(!this.diffusionSettings()) return;
    if(!this.newCollectionData()){
      this._dialog.open(NewCollectionDialogComponent, {
          panelClass: ['char-creator-dialog-box']
        })
      .afterClosed()
      .subscribe((result: NewCollection) => {
        if(!result) return; 
        this.newCollectionData.set(result);
        this._openCharCreator();
      })
    }
    else this._openCharCreator();
  }
  private _openCharCreator(){
    if(!this.newCollectionData()) return;
    this._dialog.open(CharacterCreatorDialogComponent, { 
      data: {
        connectedWallet: this._smartContractsService.connectedWallet,
        diffusionSettings: this.diffusionSettings(),
        isForManagement: true
      },
      panelClass: ['char-creator-dialog-box']
    })
    .afterClosed()
    .subscribe((result: CharCreatorResult) => {
      if(result){ 
        if(result.success && result.unsavedCharacter){
          this._notificationsService.openSnack(ESnackAlertType.SUCCESS, result.message);
          const collectionData = this.newCollectionData();
          if(collectionData){
            let charMetadata: CharacterMetadata = {
              name: result.unsavedCharacter.character.name,
              description: result.unsavedCharacter.character.comment,
              image: result.unsavedCharacter.base64,
              profile: this._mapper.randomWorldsToCharacterProfile(result.unsavedCharacter.character),
              attributes: [
                this._mapper.rawTrait('rarity', 'UNSET'),
                this._mapper.rawTrait('price', 0.0)
              ]
            }
            charMetadata.attributes= [
              ...charMetadata.attributes, 
              charMetadata.profile.moods.map(mood => this._mapper.rawTrait("mood", mood)),
              charMetadata.profile.ambiences.map(ambience => this._mapper.rawTrait("ambience", ambience))
            ]
            let newAsset:CatalogueModel ={
              contractAddress:'NONE',
              collectionName: collectionData.name,
              collectionSymbol: collectionData.symbol,
              collectionDescription: collectionData.description,
              logoUrl: `url(${this._base64Prefix}${collectionData.imageB64})`,
              collectionUrl: `url(${this._base64Prefix}${collectionData.imageB64})`,
              maxMints: collectionData.maxMints,
              price: collectionData.price,
              name: `${charMetadata.name}-${this.newAssets().length}`, // dev only
              description: charMetadata.description,
              metadata: charMetadata,
              mints:0,
              paymentTokens: [],
              imageEndpoint: result.unsavedCharacter?.base64.startsWith(this._base64Prefix) ? result.unsavedCharacter?.base64 : `${this._base64Prefix}${result.unsavedCharacter.base64}`,
              fileName: '',
              fileExtension: '',
              available: true
            }
            this.newAssets.update(v => [...this.newAssets(), newAsset]);
          }
        }
        else this._notificationsService.openSnack(ESnackAlertType.WARN, result.message);
      }
    })
  }
  public onCardButtonClicked(event:NftCardClickAction){
    let asset: CatalogueModel = event.asset as CatalogueModel;
    switch(event.name){
      case EAppButtons.EDIT_ASSET:
        if(this.selectedAssets().some(x => x.name === asset.name))
          this.onCardButtonClicked({name: 'select', asset: asset});
        this.onAssetSelect(asset, true);      
        break;
      case EAppButtons.VIEW:
        this.onAssetSelect(asset, false);
        break;
      case EAppButtons.REMOVE:
        this.newAssets.update(assets => [...assets.filter(a => (a as CatalogueModel).name !== asset.name)]);
        this.selectedAssets.update(assets => [...assets.filter(a => (a as CatalogueModel).name !== asset.name)])
        break;
      case EAppButtons.SELECT:
        if(!this.selectedAssets().some(x => x.name === asset.name)){
          this.selectedAssets.update(v => [...this.selectedAssets().filter(a => a.name !== asset.name), asset]);
          this.onCardBtnChange.emit({buttonId: EAppButtons.SELECT, selected: true, contract: asset.contractAddress, tokenId: `${asset.name}`});
        }
        else{
          this.selectedAssets.update(v => this.selectedAssets().filter(x => x.name !== asset.name));
          this.onCardBtnChange.emit({buttonId: EAppButtons.SELECT, selected: false, contract: asset.contractAddress, tokenId: `${asset.name}`});
        }

        break;
    }
  }
  public onAssetSelect(model:CatalogueModel, isEdit: boolean){
      let cfg = new MatDialogConfig();
      cfg.data = isEdit ? {model:model} :{model:model, showContractData:true, isCharCreate: true}
      Object.assign(cfg, CHAR_DETAIL_DIALOG_SIZE);
      if(isEdit){
        this._dialog.open(AssetEditorDialogComponent, cfg)
          .afterClosed()
          .subscribe((result: CharCreatorResult) => {
            if(!result) return;
            if(result.success){
              this._notificationsService.push(result.message);  
            }
            else this._notificationsService.openSnack(ESnackAlertType.ERROR, result.message);
          })
      }
      else this._dialog.open(CharDetailDialogComponent, cfg)
    }
  
}
