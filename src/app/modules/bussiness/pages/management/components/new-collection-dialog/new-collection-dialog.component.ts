import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialogRef } from '@angular/material/dialog';
import { DomSanitizer } from '@angular/platform-browser';
import { switchMap } from 'rxjs';
import { appSquaredButton } from 'src/app/core/constants/configs/squared-button';
import { NewCollection } from 'src/app/core/interfaces/business/prompting.interface';
import { ImagesService } from 'src/app/modules/bussiness/services/images.service';
import { BaseComponent } from 'src/app/modules/shared/components/base.component';
import { SquaredButtonConfig } from 'src/app/modules/shared/components/squared-button/squared-button.model';
import { ESnackAlertType } from 'src/app/modules/shared/models/common-enums';

@Component({
  selector: 'app-new-collection-dialog',
  templateUrl: './new-collection-dialog.component.html',
  styleUrl: './new-collection-dialog.component.scss'
})
export class NewCollectionDialogComponent extends BaseComponent implements OnInit {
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

  public get canSubmit():boolean{
    return this.collectionName.trim() !== '';
  }

  public get canSkipImage() : boolean{
    return this._base64Images.size > 1;
  }
  ngOnInit(): void {
    if(this.collectionLogo().startsWith('./assets'))
      this._defaultImageToBase64('assets/images/MetamaskIconBrown.png');
  }
  public onSubmit(){
    this.collectionName = this.collectionName.trim();
    this.collectionDescription = this.collectionDescription.trim();
    this.collectionSymbol = this.collectionSymbol.trim();

    if(this.collectionName){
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
      imageb64: base64
    };

    this._dialogRef.close(newCollection);
  }

  public onImageEditComment(){
    this.isCommentOpen.set(!this.isCommentOpen());
  }
  public onGenerateLogo(){

  }
  public onSkipImage(isLeft: boolean){
    this._imageIdx = isLeft ? Math.max(0, this._imageIdx - 1) : Math.min(this._imageIdx + 1, this._base64Images.size - 1);
    let base64 = this._base64Images.get(this._imageIdx) ?? this._defaultBase64;
    this.collectionLogo.set(this._sanitizer.bypassSecurityTrustResourceUrl(`data:image/png;base64,${base64}`));
  }
 private _defaultImageToBase64(path: string): void {
  this._http.get(path, { responseType: 'blob' }).pipe(
    switchMap(blob => this._blobToDataUrl(blob)),
    takeUntilDestroyed(this._destroyRef),
  ).subscribe({
    next: dataUrl => {
      this._defaultBase64 = dataUrl;
      this._base64Images.set(0, dataUrl);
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
