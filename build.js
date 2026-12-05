/* oxlint-disable require-unicode-regexp */
'use strict';

const path = require('path'),
	fs = require('fs'),
	esbuild = require('esbuild'),
	{red, ReplacableString} = require('@bhsd/nodejs');

const shim = [
		// 'augmentConfig', // implicitly shimmed by getConfigForFile
		'colordUtils',
		'createStylelint',
		'descriptionlessDisables',
		'emitWarning',
		'filterFilePaths',
		'fromJSON',
		'getConfigForFile',
		'getFileIgnorer',
		'getFormatter',
		'ident',
		'invalidScopeDisables',
		'isPathIgnored',
		'isPathNotFoundError',
		'map-generator',
		'needlessDisables',
		'normalizeFilePath',
		'normalizeFixMode',
		'no-work-result',
		'previous-map',
		'resolveFilePath',
		'sourceMap',
		'stripComments',
		'suppressionsService',
		'timing',
		'trace',
		'unscopedDisables',
		'warn-once',
	],
	toSorted = 'declaration-block-no-redundant-longhand-properties',
	toReversed = ['property-layout-mappings', 'declaration-property-value-no-unknown'],
	shimSet = new Set([
		...shim,
		'create',
	]),
	originalSet = new Set(),
	resolvePath = path.join('build', 'resolve'),
	loadPath = path.join('build', 'load'),
	shimPath = path.resolve('shim');

if (!fs.existsSync(resolvePath)) {
	fs.mkdirSync(resolvePath, {recursive: true});
}
if (!fs.existsSync(loadPath)) {
	fs.mkdirSync(loadPath, {recursive: true});
}

let min = false;

const /** @type {esbuild.Plugin} */ plugin = {
	name: 'alias',
	setup(build) {
		build.onResolve(
			{
				filter: new RegExp(
					String.raw`/(?:${
						shim.join('|')
					})(?:\.m?js)?$|/convertor/create\.js$`,
				),
			},
			({path: p, resolveDir}) => {
				const {name, ext} = path.parse(p),
					file = name + (ext || '.js'),
					fullPath = path.join(resolveDir, p);
				if (min && resolveDir !== shimPath) {
					if (!shimSet.has(name) && !originalSet.has(fullPath)) {
						throw new Error(`Ambiguous shim name: ${name}`);
					}
					shimSet.delete(name);
					originalSet.add(fullPath);
					fs.copyFileSync(require.resolve(fullPath), path.resolve(resolvePath, file));
				}
				return {
					path: path.join(shimPath, file),
				};
			},
		);
		build.onLoad(
			{
				filter: new RegExp(
					String.raw`/(?:(?:${toSorted}|${toReversed.join('|')})/index|${
						[
							'lintSource',
							'reportUnknownRuleNames',
							'postcss',
							'standalone',
						].join('|')
					})\.mjs$|/(?:${
						[
							'attribute',
							'lib/container',
							'syntax/create',
							'walker/create',
							'css-syntax-error',
							'generic',
							'import',
							'input',
							'lazy-result',
							'Lexer',
							'List',
							'lib/node',
							'postcss',
							'dist/processor',
							'lib/processor',
							'structure',
						].join('|')
					})\.js$`,
				),
			},
			({path: p}) => {
				const basename = path.basename(p),
					extname = path.extname(basename),
					contents = new ReplacableString(fs.readFileSync(p, 'utf8'), p);
				let base = path.basename(basename, extname);
				switch (base) {
					case 'attribute':
						contents.replaceAll(
							/^([ \t]+)Attribute\.prototype\.(getQuotedValue|_determineQuoteMark|setValue|(?:smart|preferred)QuoteMark) = function\s*\(.+?^\1\};?$/gmsu,
							'',
							5,
						);
						break;
					case 'container':
						contents.replaceAll(
							/^([ \t]+)(?:getProxyProcessor|cleanRaws|replaceValues)\(.+?^\1\}$/gmsu,
							'',
							3,
						);
						break;
					case 'create':
						base = path.basename(p.slice(0, p.lastIndexOf('/')));
						if (base === 'syntax') {
							contents.replaceAll(
								/^[ \t]+(?:tokenize|(?:from|to)PlainObject|(?:createLexer|find(?:Last|All)): .+),$/gmu,
								'',
								6,
							);
						} else {
							contents.replaceAll(
								/^([ \t]+)walk\.find(?:Last|All) = .+?\1\};$/gmsu,
								'',
								2,
							);
						}
						break;
					case 'css-syntax-error':
						contents.replace(
							/(?<=^([ \t]+)showSourceCode\().+?^\1\}$/msu,
							') { return ""; }',
						);
						break;
					case 'generic':
						contents.replace(
							/^[ \t]*'an-plus-b': .+$/mu,
							'',
						);
						break;
					case 'import':
						contents.replace(
							/(?<=^const parseFunctions = \{).+?(?=^\};$)/msu,
							'',
						);
						break;
					case 'index':
						base = path.basename(p.slice(0, p.lastIndexOf('/')));
						if (base === toSorted) {
							/** @todo 移除Array.prototype.toSorted的polyfill */
							contents.replace(
								/\.toSorted\(/gu,
								'.slice().sort(',
								true,
							);
						}
						if (toReversed.includes(base)) {
							/** @todo 移除Array.prototype.toReversed的polyfill */
							contents.replace(
								'.toReversed(',
								'.slice().reverse(',
							);
						}
						break;
					case 'input':
						contents
							.replaceAll(
								/^(?:([ \t]+)(?:mapResolve\(|if \(pathAvailable && sourceMapAvailable\))[\s\S]+?^\1\}|let sourceMapAvailable = .+)$|(?<=^([ \t]+)if \(\s+!pathAvailable)\s+\|\|[\s\S]+?\2(?=\) \{$)/gmu,
								'',
								4,
							)
							.replace(
								/(?<=^let pathAvailable = ).+$/mu,
								'false',
							)
							.replace(
								/(?<=^([ \t]+)origin\().+?^\1\}$/msu,
								') { return false; }',
							);
						break;
					case 'lazy-result':
						contents
							.replaceAll(
								/^([ \t]+)(?:catch|finally|then|runOnRoot|handleError|visitTick|(?:visit|walk)Sync)\(.+?^\1\}$/gmsu,
								'',
								8,
							)
							.replace(
								/(?<=^([ \t]+)prepareVisitors\().+?^\1\}$/msu,
								') {}',
							)
							.replace(
								/(?<=^([ \t]+)async runAsync\().+?^\1\}$/msu,
								`) {
									this.plugin = 0;
									this.prepareVisitors();
									this.processed = true;
									return this.stringify();
								}`,
							)
							.replace(
								/(?<=^([ \t]+)sync\().+?^\1\}$/msu,
								`) {
									if (this.error) throw this.error;
									if (this.processed) return this.result;
									this.processed = true;
									if (this.processing) throw this.getAsyncError();
									this.prepareVisitors();
									return this.result;
								}`,
							);
						break;
					case 'Lexer':
						contents.replaceAll(
							/^([ \t]+)(?:find(?:DeclarationValue|All)Fragments|match|dump|toString|validate|checkStructure|matchDeclaration|getAtrule(?:Prelude|Descriptor))\(.+?^\1\}$/gmsu,
							'',
							10,
						);
						break;
					case 'lintSource':
						contents
							.replace(
								/^([ \t]+)if \(options\.cache && .+\) \{[\s\S]+?^\1\}$/mu,
								'',
							)
							.replace(
								/(?<=^async function createEmptyPostcssResult\().+?^\}/msu,
								') {}',
							);
						break;
					case 'List':
						contents.replaceAll(
							/^([ \t]+)(?:fromArray|forEachRight|copy|(?:next|prev)Until|(?:prepend|insert)Data|(?:pre|ap)pendList)\(.+?^\1\}$/gmsu,
							'',
							9,
						);
						break;
					case 'node':
						contents.replaceAll(
							/^([ \t]+)(?:getProxyProcessor|toProxy|cleanRaws)\(.+?^\1\}$/gmsu,
							'',
							3,
						);
						break;
					case 'postcss':
						if (extname === '.mjs') {
							contents.replaceAll(
								/^export const (?!Node ).+$/gmu,
								'',
								23,
							);
						} else {
							contents.replace(
								/^postcss\.plugin = .+?^\}$/msu,
								'',
							);
						}
						break;
					case 'processor':
						base = path.basename(p.slice(0, p.lastIndexOf('/')));
						if (base === 'lib') {
							contents
								.replace(
									/(?<=^([ \t]+)normalize\().+?^\1\}$/msu,
									') { return []; }',
								)
								.replace(
									/^([ \t]+)use\(.+?^\1\}$/msu,
									'',
								);
						} else {
							contents
								.replace(
									/(?<=^var BOUND_METHODS = \[).+?(?=\];$)/mu,
									'"astSync", "processSync"',
								)
								.replaceAll(
									/^([ \t]+)Processor\.prototype\.(_shouldUpdateSelector|_run|ast|process|transform(?:Sync)?) = function\s*\(.+?^\1\};?$/gmsu,
									'',
									6,
								);
						}
						break;
					case 'reportUnknownRuleNames':
						contents.replace(
							/(?<=^function extractSuggestions\().+?^\}$/msu,
							') { return []; }',
						);
						break;
					case 'standalone':
						contents
							.replaceAll(
								/^([ \t]*)(?:const (?:debug|startTime|isAlwaysIgnored) = .+;|if \(\n[ \t]+absoluteCodeFilename &&[\s\S]+?^\1\})$/gmu,
								'',
								4,
							)
							.replace(
								/const entries = .+?return result;\n\}/su,
								'}',
							)
							.replace(
								/(?<=function postProcessStylelintResult\().+^\}$/msu,
								') {}',
							);
						break;
					case 'structure':
						contents.replace(
							/(?<= = )processStructure\(.+(?=;$)/mu,
							'{}',
						);
					// no default
				}
				if (min) {
					if (basename === 'index.mjs') {
						fs.copyFileSync(p, path.resolve(loadPath, `${base}.mjs`));
					} else if (basename === 'processor.js' || basename === 'create.js') {
						fs.copyFileSync(p, path.resolve(loadPath, `${base}-${basename}`));
					} else {
						fs.copyFileSync(p, path.resolve(loadPath, basename));
					}
				}
				return {contents: contents.input};
			},
		);
	},
};

const stylelint = require.resolve('stylelint');
const /** @type {esbuild.BuildOptions} */ config = {
	entryPoints: [path.join(stylelint, '..', 'standalone.mjs')],
	outfile: 'build/stylelint.js',
	charset: 'utf8',
	bundle: true,
	format: 'esm',
	logLevel: 'info',
	plugins: [plugin],
	alias: {
		fs: './shim/fs.mjs',
		'node:fs/promises': './shim/fs-promises.mjs',
		module: './shim/module.mjs',
		'nanoid/non-secure': './shim/nanoid.js',
		'node:os': './shim/os.mjs',
		path: './shim/path.mjs',
		'node:path': './shim/path.mjs',
		picocolors: './shim/picocolors.js',
		'postcss-safe-parser': './shim/postcss-safe-parser.js',
		'node:process': './shim/process.mjs',
		'stylelint/lib/formatters/jsonFormatter': path.join(stylelint, '..', 'formatters', 'jsonFormatter.mjs'),
		'stylelint/lib/normalizeAllRuleSettings': path.join(stylelint, '..', 'normalizeAllRuleSettings.mjs'),
		'stylelint/utils/ReferenceRootsCache': path.join(stylelint, '..', 'utils', 'ReferenceRootsCache.mjs'),
		url: './shim/url.mjs',
		'util-deprecate': './shim/util-deprecate.js',
		'write-file-atomic': './shim/write-file-atomic.mjs',
	},
};

(async () => {
	await esbuild.build(config);
	min = true;
	await esbuild.build({
		...config,
		minify: true,
		outfile: 'bundle/standalone.min.js',
		legalComments: 'external',
		banner: {
			js: `const isSetLike = obj => {
				if (
					!obj
					|| typeof obj !== 'object' && typeof obj !== 'function'
					|| typeof obj.size !== 'number' || obj.size < 0 || Number.isNaN(obj.size)
					|| typeof obj.has !== 'function'
					|| typeof obj.keys !== 'function' || typeof obj.keys()?.[Symbol.iterator] !== 'function'
				) {
					throw new TypeError('Argument must be a Set-like object');
				}
			};
			Set.prototype.union ??= function (other) {
				isSetLike(other);
				const result = new Set(this);
				for (const item of other) {
					result.add(item);
				}
				return result;
			};
			Set.prototype.isDisjointFrom ??= function (other) {
				isSetLike(other);
				const [smaller, larger] = this.size < other.size ? [this, other] : [other, this];
				for (const item of smaller) {
					if (larger.has(item)) {
						return false;
					}
				}
				return true;
			};`,
		},
	});
	if (shimSet.size > 0) {
		console.error(
			red('The following shims were not used in the bundle: ') + [...shimSet].join(', '),
		);
	}
})();
