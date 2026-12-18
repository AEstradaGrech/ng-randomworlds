import { computed, signal } from "@angular/core";

export interface ExportItem{
    isBase64: boolean,
    name: string,
    data: string,
    fileExtension?:string
}
export class ZipFolder {
    private _name = signal<string>('');
    private _items = signal<ExportItem[]>([]);
    private _subfolders = signal<ZipFolder[]>([]);

    public name = computed<string>(() => this._name());
    public items = computed<ExportItem[]>(() => this._items());
    public subfolders = computed<ZipFolder[]>(() => this._subfolders());

    constructor(name:string, items: ExportItem[] = [], subfolders: ZipFolder[] = []){
        this._name.set(name);
        this._items.set(items);
        this._subfolders.set(subfolders);
    }

    public rename(name:string){
        if(name && name.trim() !== '')
            this._name.set(name);
    }
    public addItem(item: ExportItem): ZipFolder{
        this._validateInput('name', item.name);
        this._validateInput('data', item.data);
        this._items.update(v => [...this.items(), item]);
        return this;
    }

    public addFile(name:string, data:string, extension:string) : ZipFolder{
        this._validateInput('name', name);
        this._validateInput('data', data);
        this._validateInput('extension', extension);
        this.addItem(this.fileItemFor(name,data,extension));
        return this;
    }
    public addImage(name:string, data:string, extension:string | undefined = undefined): ZipFolder{
        this._validateInput('name', name);
        this._validateInput('data', data);
        this.addItem(this.imageItemFor(name,data,extension));
        return this;
    }
    public addFolder(folder: ZipFolder): ZipFolder{
        this._validateInput('name', folder.name());
        this._subfolders.update(v => [...this._subfolders(), folder]);
        return folder;
    }

    public removeSubfolder(name:string): ZipFolder{
        this._subfolders.update(v => [...this._subfolders().filter(folder => folder.name() !== name)]);
        return this;
    }

    public clearItems(){
        this._items.update(v => []);
    }

    public clearSubfolders(){
        this._subfolders.update(v => []);
    }

    public clear(onlyContent: boolean = true){
        if(!onlyContent)
            this._name.set('');

        this.clearItems();
        this.clearSubfolders();
    }
    // for chaining
    public continueWith(folder: ZipFolder) : ZipFolder{
        return folder;
    }

    public fileItemFor(name:string, data:string, extension:string) : ExportItem{
        return {
            name: name,
            data: data,
            fileExtension: extension,
            isBase64: false
        }
    }

    public imageItemFor(name:string, data:string, extension:string | undefined = undefined) : ExportItem{
        return {
            name: name,
            data: data,
            fileExtension: extension,
            isBase64: true
        }
    }

    private _validateInput(propName: string, value:string){
        if(!value || value.trim() === '')
            throw new Error(`Invalid folder configuration parameter ${propName}`);
        value = value.trim();

        if(propName === 'extension' && value.startsWith('.'))
            value = value.replace('.', '');
    }
}

