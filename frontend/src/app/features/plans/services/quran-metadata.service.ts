import { Injectable, inject } from '@angular/core';
import { ApiService } from '@core/http/api.service';
import { Observable } from 'rxjs';
import { QuranMetadataResponse } from '../models/plan-wizard.models';

@Injectable({
  providedIn: 'root'
})
export class QuranMetadataService {
  private readonly api = inject(ApiService);

  getQuranMetadata(): Observable<QuranMetadataResponse> {
    return this.api.get<QuranMetadataResponse>('quran/metadata');
  }
}
