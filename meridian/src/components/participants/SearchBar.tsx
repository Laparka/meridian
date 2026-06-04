import { InputField } from '../ui/InputField.tsx';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
}

export function SearchBar({ value, onChange }: SearchBarProps) {
  return (
    <div data-component="SearchBar">
      <InputField
        leadingIcon="search"
        placeholder="Search members..."
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
