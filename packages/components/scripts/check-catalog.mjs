import * as runtime from '@w3d/components';
import { Component } from '@w3d/core';
import { componentMetadataTypes, createComponentMetadata } from '@w3d/components/catalog';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function hasPrototypeMethod(type, name) {
    for (let prototype = type.prototype; prototype && prototype !== Object.prototype; prototype = Object.getPrototypeOf(prototype)) {
        const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
        if (descriptor) return typeof descriptor.value === 'function';
    }
    return false;
}

export function findNonJsonValues(value, label = 'metadata') {
    const errors = [];
    const ancestors = new Set();
    function visit(item, location) {
        if (item === null || ['string', 'boolean'].includes(typeof item)) return;
        if (typeof item === 'number' && Number.isFinite(item)) return;
        if (typeof item !== 'object') { errors.push(`${location}: not a JSON value`); return; }
        if (ancestors.has(item)) { errors.push(`${location}: circular value`); return; }
        const array = Array.isArray(item);
        if (!array && ![Object.prototype, null].includes(Object.getPrototypeOf(item))) {
            errors.push(`${location}: non-plain object`);
            return;
        }
        ancestors.add(item);
        const properties = Object.getOwnPropertyDescriptors(item);
        if (array) {
            for (let index = 0; index < item.length; index++) {
                if (!Object.hasOwn(properties, index)) errors.push(`${location}[${index}]: array hole`);
            }
        }
        for (const key of Reflect.ownKeys(properties)) {
            if (array && key === 'length') continue;
            const descriptor = properties[key];
            const target = `${location}.${String(key)}`;
            if (typeof key !== 'string' || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) {
                errors.push(`${target}: non-JSON property`);
            } else if (array && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= item.length)) {
                errors.push(`${target}: named array property`);
            } else visit(descriptor.value, target);
        }
        ancestors.delete(item);
    }
    visit(value, label);
    return errors;
}

export function validateCatalog(exports, base, types, describe) {
    const errors = [];
    const classes = Object.keys(exports).filter((name) => typeof exports[name] === 'function' && exports[name].prototype instanceof base);
    if (new Set(types).size !== types.length) errors.push('Duplicate catalog types');
    for (const name of classes) if (!types.includes(name)) errors.push(`Missing descriptor: ${name}`);
    for (const type of types) {
        if (!classes.includes(type)) { errors.push(`Descriptor has no component class: ${type}`); continue; }
        const metadata = describe(type);
        if (!metadata || typeof metadata !== 'object') { errors.push(`Missing metadata: ${type}`); continue; }
        for (const field of ['displayName', 'description', 'category']) {
            if (typeof metadata[field] !== 'string' || !metadata[field].trim()) errors.push(`${type}: missing ${field}`);
        }
        if (!metadata.defaultConfig || typeof metadata.defaultConfig !== 'object' || Array.isArray(metadata.defaultConfig)) {
            errors.push(`${type}: defaultConfig must be an object`);
        }
        const methods = metadata.methods || [];
        const names = methods.map((method) => method.name);
        if (new Set(names).size !== names.length) errors.push(`${type}: duplicate methods`);
        for (const name of names) {
            if (!hasPrototypeMethod(exports[type], name)) errors.push(`${type}: missing prototype method ${name}`);
        }
        errors.push(...findNonJsonValues(metadata, type));
    }
    return { errors, classCount: classes.length, descriptorCount: types.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = validateCatalog(runtime, Component, componentMetadataTypes, createComponentMetadata);
    if (result.errors.length) throw new Error(result.errors.join('\n'));
    process.stdout.write(`Catalog coverage passed: ${result.classCount} component classes, ${result.descriptorCount} descriptors. Schemas and method behavior require separate verification.\n`);
}
