export async function loadIndustrialRuntimeInstaller() {
    const { installIndustrialRuntime } = await import('@w3d/components/installIndustrialRuntime');
    return installIndustrialRuntime;
}
