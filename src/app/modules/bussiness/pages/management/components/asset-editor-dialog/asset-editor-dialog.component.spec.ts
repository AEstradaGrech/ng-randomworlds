import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AssetEditorDialogComponent } from './asset-editor-dialog.component';

describe('AssetEditorDialogComponent', () => {
  let component: AssetEditorDialogComponent;
  let fixture: ComponentFixture<AssetEditorDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AssetEditorDialogComponent]
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(AssetEditorDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
