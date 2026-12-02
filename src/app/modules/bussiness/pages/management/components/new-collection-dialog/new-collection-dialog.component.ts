import { Component, signal } from '@angular/core';
import { appSquaredButton } from 'src/app/core/constants/configs/squared-button';
import { SquaredButtonConfig } from 'src/app/modules/shared/components/squared-button/squared-button.model';

@Component({
  selector: 'app-new-collection-dialog',
  templateUrl: './new-collection-dialog.component.html',
  styleUrl: './new-collection-dialog.component.scss'
})
export class NewCollectionDialogComponent {
  public squaredButtonConfig: SquaredButtonConfig = appSquaredButton;
  public collectionLogo = signal<string>('./assets/images/MetamaskIconBrown.png');
  public isCommentOpen = signal<boolean>(false);
  public onSubmit(){

  }

  public onImageEditComment(){
    this.isCommentOpen.set(!this.isCommentOpen());
  }
}
