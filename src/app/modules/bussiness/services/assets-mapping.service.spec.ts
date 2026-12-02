import { TestBed } from '@angular/core/testing';

import { AssetsMappingService } from './assets-mapping.service';

describe('AssetsMappingService', () => {
  let service: AssetsMappingService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AssetsMappingService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
