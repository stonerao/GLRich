export function decimalIdentity(value: string): string | null {
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(value);
    if (!match) return null;
    const fraction = match[3] || '', initial = (match[2] + fraction).replace(/^0+/, '');
    if (!initial) return match[1] + '0';
    const significant = initial.replace(/0+$/, ''), exponent = BigInt(match[4] || '0') - BigInt(fraction.length) + BigInt(initial.length - significant.length);
    return match[1] + significant + 'e' + exponent;
}
