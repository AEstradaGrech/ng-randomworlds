import { Injectable } from '@angular/core';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { catchError, defer, map, Observable, switchMap } from 'rxjs';
import { ZipFolder } from '../models/export-service.models';
@Injectable({
  providedIn: 'root'
})
export class ExportService {

  public saveZip(zip:JSZip, zipName:string){
    zip.generateAsync({type:"blob"})
      .then(function(content) {
          saveAs(content, `${zipName}.zip`);
      });
    }

  public saveZipObservable(zip: JSZip, zipName:string) : Observable<boolean>{
    const errorMessage = 'An error has occured while saving the zip file';
    return defer(() => zip.generateAsync({type:"blob"}))
      .pipe(
        catchError(error => { throw new Error(`${errorMessage}: ${error.message}`)}),
        map(content => {
          try{
            saveAs(content, `${zipName}.zip`);
            return true;
          }
          catch(error){
            throw new Error(`${errorMessage}: ${error instanceof Error ? error.message : 'Save ZIP error'}`)
          }
        })
      )
    }

    public saveAsZipObservable(root: ZipFolder){
      const zip = new JSZip();
      this._addFolderFiles(root, zip, true);
      return this.saveZipObservable(zip, root.name());
    }
    private _addFolderFiles(folderModel: ZipFolder, parentFolder: JSZip, isRoot: boolean = false){
      let zipFolder = isRoot ? parentFolder : parentFolder.folder(folderModel.name());
      if(zipFolder){
        let folder = zipFolder;
        folderModel.items().forEach(file => this._addZipFolderFile(folder, file.isBase64, file.name, file.data, file.fileExtension));
        folderModel.subfolders().forEach(subfolder => this._addFolderFiles(subfolder, folder));
      }
    }
    private _addZipFolderFile(zip: JSZip, isBase64: boolean, name:string, data:string, fileExtension: string | undefined) {
      switch(isBase64){
        case(false):
          if(fileExtension)
            zip.file(`${name}.${fileExtension}`, data);
        break;
        case(true):
        console.log('--adding image--', name);
          zip.file(name, data, {base64: true});
        break;
      }

    }
}
