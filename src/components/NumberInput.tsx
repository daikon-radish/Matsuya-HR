import { useEffect, useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & { value: number; onChange: (n: number) => void };

/** A number box that can be emptied while typing. Binding the number directly puts a 0 back as soon as you erase it. */
export default function NumberInput({ value, onChange, onBlur, ...rest }: Props) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((t) => (Number(t) === value ? t : String(value)));
  }, [value]);
  return (
    <input
      {...rest}
      type="number"
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/^0+(?=\d)/, '');
        setText(t);
        onChange(Number(t));
      }}
      onBlur={(e) => {
        setText(String(value));
        onBlur?.(e);
      }}
    />
  );
}
