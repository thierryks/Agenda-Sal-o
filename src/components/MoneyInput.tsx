import { centsFromTyped, money } from '@/lib/format';
import { Input } from './ui';

export function MoneyInput({ value, onChange, invalid, editable }: { value: number; onChange: (cents: number) => void; invalid?: boolean; editable?: boolean }) {
  return (
    <Input
      value={money(value)}
      onChangeText={(t) => onChange(centsFromTyped(t))}
      keyboardType="number-pad"
      invalid={invalid}
      editable={editable}
      selection={{ start: money(value).length, end: money(value).length }}
    />
  );
}
