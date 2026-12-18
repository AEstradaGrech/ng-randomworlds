import { Injectable } from '@angular/core';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { catchError, defer, map, Observable, switchMap } from 'rxjs';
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
}
