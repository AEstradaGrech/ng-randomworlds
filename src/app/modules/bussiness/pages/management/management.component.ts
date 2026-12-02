import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { SmartContractsService } from '../../services/smart-contracts.service';
import { CharacterCreatorDialogComponent } from '../assets-view/components/character-creator-dialog/character-creator-dialog.component';
import { ESnackAlertType } from 'src/app/modules/shared/models/common-enums';
import { BaseComponent } from 'src/app/modules/shared/components/base.component';
import { MatDialog } from '@angular/material/dialog';
import { ImagesService } from '../../services/images.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProviderSettingsDto } from 'src/app/modules/shared/models/images.interfaces';
import { CharCreatorResult, NewCollectionCharacter, TicketDto } from 'src/app/core/interfaces/business/prompting.interface';

@Component({
  selector: 'app-management',
  templateUrl: './management.component.html',
  styleUrl: './management.component.scss'
})
export class ManagementComponent extends BaseComponent implements OnInit {

  public selectedMode = signal<string>('manage-contracts');
  public loading = signal<boolean>(false);
  public newAssets = signal<NewCollectionCharacter[]>([]);

  private _smartContractsService: SmartContractsService = inject(SmartContractsService);
  private _imagesService: ImagesService = inject(ImagesService);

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

  public onModeSelected(mode:string){
    this.selectedMode.set(mode);
  }

  public onCreateCharacterClick(){
    if(!this.diffusionSettings()) return;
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
            let newAsset: NewCollectionCharacter ={
              character: result.unsavedCharacter.character,
              base64: result.unsavedCharacter.base64,
              price: 0.0,
              rarity: 'UNSET'
            }
            this.newAssets.update(v => [...this.newAssets(), newAsset]);
          }
          else this._notificationsService.openSnack(ESnackAlertType.WARN, result.message);
        }
    })
  }
}
