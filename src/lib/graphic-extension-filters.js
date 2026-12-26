// The installed VM and renderer can predate the native geometry extensions.
// Check both ends of each feature before offering it in the library.
const graphicExtensionFilters = ({extensionManager, renderer}) => {
    const stretch = extensionManager.isBuiltinExtension('blockdiastretch') &&
        Boolean(renderer && typeof renderer.getContainerGeometryFrame === 'function');
    const clipping = extensionManager.isBuiltinExtension('clipping') &&
        Boolean(renderer && typeof renderer.updateDrawableCostumeMask === 'function');
    return {
        builtin: ({extensionId}) => {
            if (extensionId === 'blockdiastretch') return stretch;
            if (extensionId === 'clipping') return clipping;
            return true;
        },
        gallery: ({extensionId}) => extensionId !== 'faceSensing' && extensionId !== 'blockdiastretch' &&
            !(stretch && extensionId === 'stretch') && !(clipping && extensionId === 'clipping')
    };
};

export default graphicExtensionFilters;
