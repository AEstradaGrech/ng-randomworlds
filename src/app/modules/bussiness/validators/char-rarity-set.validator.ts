import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { ECharRarity } from '../models/enums';

// Factory function — accepts a parameter, returns a ValidatorFn
export function raritySet(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    return control.value === 'UNSET' || !Object.keys(ECharRarity).includes(control.value) ? { invalidValue: { value: control.value } } :  null;
  };
}
