.PHONY: test check package

test:
	npm test
	python3 -m unittest discover -s tests -p 'test_*.py' -v

check: test
	glib-compile-schemas --strict --dry-run schemas
	node --check extension.js
	node --check prefs.js
	node --check timer.js

package:
	python3 tools/package.py
