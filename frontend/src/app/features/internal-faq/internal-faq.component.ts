import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FaqContentComponent } from '../../shared/components/faq-content/faq-content.component';

@Component({
  selector: 'app-internal-faq',
  standalone: true,
  imports: [CommonModule, FaqContentComponent],
  templateUrl: './internal-faq.component.html'
})
export class InternalFaqComponent {}
