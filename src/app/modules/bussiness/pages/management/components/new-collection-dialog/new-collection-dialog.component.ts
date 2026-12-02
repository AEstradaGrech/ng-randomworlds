import { HttpClient } from '@angular/common/http';
import { AfterViewInit, Component, computed, DestroyRef, ElementRef, inject, OnInit, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { DomSanitizer } from '@angular/platform-browser';
import { catchError, EMPTY, finalize, map, Observable, switchMap } from 'rxjs';
import { appSquaredButton } from 'src/app/core/constants/configs/squared-button';
import { NewCollection } from 'src/app/core/interfaces/business/prompting.interface';
import { ImagesService } from 'src/app/modules/bussiness/services/images.service';
import { BaseComponent } from 'src/app/modules/shared/components/base.component';
import { SquaredButtonConfig } from 'src/app/modules/shared/components/squared-button/squared-button.model';
import { ESnackAlertType } from 'src/app/modules/shared/models/common-enums';
import { GenerateImageRequest, ProviderSettingsDto } from 'src/app/modules/shared/models/images.interfaces';

@Component({
  selector: 'app-new-collection-dialog',
  templateUrl: './new-collection-dialog.component.html',
  styleUrl: './new-collection-dialog.component.scss'
})
export class NewCollectionDialogComponent extends BaseComponent implements OnInit{
  data = inject(MAT_DIALOG_DATA);
  public squaredButtonConfig: SquaredButtonConfig = appSquaredButton;
  public collectionLogo = signal<any>('./assets/images/MetamaskIconBrown.png');
  public isCommentOpen = signal<boolean>(false);
  public isLoading = signal<boolean>(false);
  public collectionName:string = '';
  public collectionSymbol: string = '';
  public collectionDescription: string = '';
  public maxMints: number = 0;
  public defaultPrice: number = 0.0;

  private _dialogRef: MatDialogRef<NewCollectionDialogComponent> = inject(MatDialogRef<NewCollectionDialogComponent>);
  private _defaultBase64!: string;
  private _base64Images: Map<number, string> = new Map<number,string>();
  
  private _imageIdx: number = 0;
  private _sanitizer: DomSanitizer = inject(DomSanitizer);
  private _http: HttpClient = inject(HttpClient);
  private _destroyRef: DestroyRef = inject(DestroyRef);
  private _imagesService: ImagesService = inject(ImagesService);
  private _diffusionSettings = signal<ProviderSettingsDto | null>(null); 
  private _defaultLogoPrompt!:string;
  public currentLogoPrompt!:string;
  private readonly base64prefix = 'data:image/png;base64,';
  @ViewChild('commentbox') commentbox!: ElementRef<HTMLTextAreaElement>;

  public get canSubmit():boolean{
    return this.collectionName.trim() !== '';
  }

  public get canSkipImage() : boolean{
    return this._base64Images.size > 1;
  }
  public canGenerateLogo = computed<boolean>(() => {
    return this._diffusionSettings() ? true : false;
  })

  ngOnInit(): void {
    if(this.collectionLogo().startsWith('./assets'))
      this._defaultImageToBase64('assets/images/MetamaskIconBrown.png');
    if(this.data && this.data.currentCollection){
      this.collectionName = this.data.currentCollection.name;
      this.collectionSymbol = this.data.currentCollection.symbol;
      this.collectionDescription = this.data.currentCollection.description;
      this.maxMints = this.data.currentCollection.maxMints;
      this.defaultPrice = this.data.currentCollection.price;
    }
    this._imagesService.getProviderSettings().pipe(
      switchMap(res => this._getLogoGeneratorPrompt$()
        .pipe(
          map(prompt => {
            this._defaultLogoPrompt = prompt.trim();
            this.currentLogoPrompt = this._defaultLogoPrompt;
            return res;
          })
        )
      ),
      takeUntilDestroyed(this._destroyRef)
    )
    .subscribe({next:settings => {
        this._diffusionSettings.set(settings);
      },
      error: error => this._notificationsService.push(`An error has occured while retrieving the diffusion service settings: ${error.message}`)
    })
  }

  private _getLogoGeneratorPrompt$() : Observable<string>{
    return this._imagesService.getLogoGenerationPrompt()
    .pipe(
      catchError(error => {
        this._notificationsService.openSnack(ESnackAlertType.WARN, `Unable to load the default logo generator prompt. ${error.message}`)
        return EMPTY;
      })
    )
  }
  public onSubmit(){
    this.collectionName = this.collectionName.trim();
    this.collectionDescription = this.collectionDescription.trim();
    this.collectionSymbol = this.collectionSymbol.trim();

    if(this.collectionName === ''){
      this._notificationsService.push('Collection must have at least a name');
      return;
    }
    let base64: string = this._base64Images.get(this._imageIdx) ?? this._defaultBase64;
    let newCollection: NewCollection ={
      name: this.collectionName,
      symbol: this.collectionSymbol,
      description: this.collectionDescription,
      price: this.defaultPrice,
      maxMints: this.maxMints,
      imageB64: base64
    };

    this._dialogRef.close(newCollection);
  }
  public canSkip(isLeft: boolean) : boolean{
    return isLeft ? this._imageIdx > 0 : this._imageIdx < this._base64Images.size -1;
  }
  public onImageEditComment(){
    this.isCommentOpen.set(!this.isCommentOpen());
    
  }
  public onGenerateLogo(){
    this.currentLogoPrompt = this.currentLogoPrompt.trim();
    if(this.currentLogoPrompt === ''){
      this._notificationsService.openSnack(ESnackAlertType.WARN, 'No prompt has been provided to generate the logo image');
      return;
    }
    let req: GenerateImageRequest = {
      name:'chartest',
      diffuser_name: this._diffusionSettings()?.current_integration_settings.current_model ?? '',
      tag: '',
      prompt: this.currentLogoPrompt,
      height: 512,
      width: 512,
      guidance: 8.5,
      num_gen: 1,
      inference_steps: 15,
      seed: null,
      db_save: false,
      file_save: false,
      cache_diffusion_pipe: true
    }
    this.isLoading.set(true);
    this._imagesService.generate(this._diffusionSettings()?.current_integration_settings.name ?? '', req)
      .pipe(
        finalize(() => { this.isLoading.set(false)}),
        takeUntilDestroyed(this._destroyRef)
      ).subscribe({
        next: res => {
          if(res.length > 0){
            this._imageIdx++;
            this._base64Images.set(this._imageIdx, res[0].base64);
            this.collectionLogo.set(this._sanitizer.bypassSecurityTrustResourceUrl(`${this.base64prefix}${res[0].base64}`));
          }
        },
        error: error =>  this._notificationsService.openSnack(ESnackAlertType.ERROR, `An error has occured while generating the LOGO image >> ${error.message}`)
    })
  }
  public onSkipImage(isLeft: boolean){
    this._imageIdx = isLeft ? Math.max(0, this._imageIdx - 1) : Math.min(this._imageIdx + 1, this._base64Images.size - 1);
    let base64 = this._base64Images.get(this._imageIdx) ?? this._defaultBase64;
    this.collectionLogo.set(this._sanitizer.bypassSecurityTrustResourceUrl(`${this.base64prefix}${base64}`));
  }
 private _defaultImageToBase64(path: string): void {
  this._http.get(path, { responseType: 'blob' }).pipe(
    switchMap(blob => this._blobToDataUrl(blob)),
    takeUntilDestroyed(this._destroyRef),
  ).subscribe({
    next: dataUrl => {
      this._defaultBase64 = dataUrl;
      this._base64Images.set(0, dataUrl.replace(`${this.base64prefix}`,''));
      if(this.data && this.data.currentCollection){
        if(`${this.base64prefix}${this.data.currentCollection.imageB64}` !== this._defaultBase64){
          this._imageIdx = 1;
          this._base64Images.set(this._imageIdx, this.data.currentCollection.imageB64);
          this.collectionLogo.set(this._sanitizer.bypassSecurityTrustResourceUrl(`${this.base64prefix}${this.data.currentCollection.imageB64}`));
        }
      }
    },
    error: () => this._notificationsService.openSnack(ESnackAlertType.WARN, 'Could not load the default collection image'),
  });
}

/** FileReader is callback-based: wrap it in a Promise so it composes with RxJS/async. */
private _blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
}
