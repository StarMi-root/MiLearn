/*
 * MiLearn WebView compatibility shim.
 *
 * The live MiLearn client uses a few APIs that are missing from older
 * Android System WebView builds. This script is injected before the web
 * client's module so the login page can still start on those devices.
 *
 * Keep this file ES5-compatible: it must itself run on the oldest WebView
 * that we are trying to support.
 */
(function () {
  'use strict';

  var w = typeof window !== 'undefined' ? window : null;
  if (!w || w.__milearnCompatInstalled) return;
  w.__milearnCompatInstalled = true;

  // Chromium < 71 has no globalThis.
  if (typeof w.globalThis === 'undefined') {
    w.globalThis = w;
  }

  // Chromium < 76 has no Promise.allSettled.
  if (w.Promise && !w.Promise.allSettled) {
    w.Promise.allSettled = function (iterable) {
      return w.Promise.all(
        Array.prototype.map.call(iterable, function (item) {
          return w.Promise.resolve(item).then(
            function (value) {
              return { status: 'fulfilled', value: value };
            },
            function (reason) {
              return { status: 'rejected', reason: reason };
            },
          );
        }),
      );
    };
  }

  // Chromium < 71 has no queueMicrotask. Use Promise as the fallback.
  if (!w.queueMicrotask) {
    w.queueMicrotask = function (callback) {
      w.Promise.resolve()
        .then(callback)
        .catch(function (error) {
          w.setTimeout(function () {
            throw error;
          }, 0);
        });
    };
  }

  // Chromium < 64 has no ResizeObserver. The app only needs the observed
  // element's width, so a resize-driven fallback is sufficient.
  if (!w.ResizeObserver && w.document) {
    var resizeObservers = [];

    var emitResize = function () {
      var observers = resizeObservers.slice();
      for (var i = 0; i < observers.length; i += 1) {
        var observer = observers[i];
        if (!observer || !observer.targets || observer.targets.length === 0) continue;
        var entries = [];
        for (var j = 0; j < observer.targets.length; j += 1) {
          var target = observer.targets[j];
          var rect = target.getBoundingClientRect
            ? target.getBoundingClientRect()
            : { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
          entries.push({
            target: target,
            contentRect: {
              width: rect.width,
              height: rect.height,
              top: rect.top,
              left: rect.left,
              right: rect.right,
              bottom: rect.bottom,
              x: rect.x || 0,
              y: rect.y || 0,
            },
          });
        }
        try {
          observer.callback(entries, observer);
        } catch (error) {
          // Do not let a chart render error break the whole app.
        }
      }
    };

    w.ResizeObserver = function (callback) {
      this.callback = callback;
      this.targets = [];
      resizeObservers.push(this);
    };
    w.ResizeObserver.prototype.observe = function (target) {
      if (this.targets.indexOf(target) === -1) this.targets.push(target);
      emitResize();
    };
    w.ResizeObserver.prototype.unobserve = function (target) {
      var index = this.targets.indexOf(target);
      if (index !== -1) this.targets.splice(index, 1);
    };
    w.ResizeObserver.prototype.disconnect = function () {
      this.targets.length = 0;
      var index = resizeObservers.indexOf(this);
      if (index !== -1) resizeObservers.splice(index, 1);
    };

    w.addEventListener('resize', emitResize, false);
    w.addEventListener('orientationchange', emitResize, false);
  }

  // Older MediaQueryList implementations only expose addListener().
  if (w.MediaQueryList && w.MediaQueryList.prototype) {
    var mediaQueryList = w.MediaQueryList.prototype;
    if (!mediaQueryList.addEventListener) {
      mediaQueryList.addEventListener = function (type, listener) {
        if (type === 'change' && this.addListener) this.addListener(listener);
      };
    }
    if (!mediaQueryList.removeEventListener) {
      mediaQueryList.removeEventListener = function (type, listener) {
        if (type === 'change' && this.removeListener) this.removeListener(listener);
      };
    }
  }

  // Chromium < 77 has no ElementInternals. Material Web uses a small part
  // of that API, mainly ARIA reflection and form-value bookkeeping.
  if (w.HTMLElement && w.HTMLElement.prototype) {
    var ariaAttributes = {
      role: 'role',
      ariaLabel: 'aria-label',
      ariaChecked: 'aria-checked',
      ariaDisabled: 'aria-disabled',
      ariaExpanded: 'aria-expanded',
      ariaHasPopup: 'aria-haspopup',
      ariaHidden: 'aria-hidden',
      ariaInvalid: 'aria-invalid',
      ariaPressed: 'aria-pressed',
      ariaRequired: 'aria-required',
      ariaSelected: 'aria-selected',
      ariaValueMax: 'aria-valuemax',
      ariaValueMin: 'aria-valuemin',
      ariaValueNow: 'aria-valuenow',
      ariaValueText: 'aria-valuetext',
      ariaDescription: 'aria-description',
      ariaLabelledBy: 'aria-labelledby',
      ariaControls: 'aria-controls',
    };

    var createInternals = function (element) {
      if (element.__milearnInternals) return element.__milearnInternals;

      var validity = {
        valueMissing: false,
        typeMismatch: false,
        patternMismatch: false,
        tooLong: false,
        tooShort: false,
        rangeUnderflow: false,
        rangeOverflow: false,
        stepMismatch: false,
        badInput: false,
        customError: false,
        valid: true,
      };
      var validationMessage = '';
      var internals = {
        get form() {
          return element.form || null;
        },
        get labels() {
          return element.labels || [];
        },
        get willValidate() {
          return true;
        },
        get validity() {
          return validity;
        },
        get validationMessage() {
          return validationMessage;
        },
        setFormValue: function () {
          // MiLearn submits through React handlers rather than native forms.
        },
        setValidity: function (flags, message) {
          var valid = true;
          if (flags) {
            for (var key in flags) {
              if (Object.prototype.hasOwnProperty.call(flags, key) && flags[key]) {
                valid = false;
              }
            }
          }
          validity.valid = valid;
          validationMessage = message || '';
        },
        checkValidity: function () {
          return validity.valid;
        },
        reportValidity: function () {
          return validity.valid;
        },
      };

      Object.keys(ariaAttributes).forEach(function (key) {
        var attribute = ariaAttributes[key];
        Object.defineProperty(internals, key, {
          get: function () {
            return element.getAttribute(attribute) || '';
          },
          set: function (value) {
            if (value === null || value === undefined || value === '') {
              element.removeAttribute(attribute);
            } else {
              element.setAttribute(attribute, String(value));
            }
          },
        });
      });

      // A minimal CustomStateSet-like object. CSS custom states are not
      // required for the MiLearn UI, but the reference must not be undefined.
      var states = {};
      internals.states = {
        add: function (value) {
          states[String(value)] = true;
        },
        delete: function (value) {
          delete states[String(value)];
        },
        has: function (value) {
          return Boolean(states[String(value)]);
        },
      };

      element.__milearnInternals = internals;
      return internals;
    };

    var nativeAttachInternals = w.HTMLElement.prototype.attachInternals;
    if (!nativeAttachInternals) {
      w.HTMLElement.prototype.attachInternals = function () {
        return createInternals(this);
      };
    } else {
      w.HTMLElement.prototype.attachInternals = function () {
        try {
          return nativeAttachInternals.apply(this, arguments);
        } catch (error) {
          return createInternals(this);
        }
      };
    }
  }

  // A few small ES2019-era methods can be absent on the same old builds.
  if (!Object.fromEntries) {
    Object.fromEntries = function (entries) {
      var result = {};
      for (var i = 0; i < entries.length; i += 1) {
        result[entries[i][0]] = entries[i][1];
      }
      return result;
    };
  }

  if (!Array.prototype.flatMap) {
    Array.prototype.flatMap = function (callback, thisArg) {
      return Array.prototype.concat.apply(
        [],
        Array.prototype.map.call(this, callback, thisArg),
      );
    };
  }

  if (!String.prototype.replaceAll) {
    String.prototype.replaceAll = function (search, replacement) {
      if (search instanceof RegExp) {
        throw new TypeError('replaceAll with a RegExp is not supported by this shim');
      }
      return this.split(search).join(replacement);
    };
  }

  if (w.Promise && !w.Promise.prototype.finally) {
    w.Promise.prototype.finally = function (callback) {
      var Constructor = this.constructor || w.Promise;
      return this.then(
        function (value) {
          return Constructor.resolve(callback()).then(function () {
            return value;
          });
        },
        function (reason) {
          return Constructor.resolve(callback()).then(function () {
            throw reason;
          });
        },
      );
    };
  }

  if (w.Element && !w.Element.prototype.replaceChildren) {
    w.Element.prototype.replaceChildren = function () {
      while (this.firstChild) this.removeChild(this.firstChild);
      for (var i = 0; i < arguments.length; i += 1) {
        var child = arguments[i];
        this.appendChild(
          child && child.nodeType ? child : w.document.createTextNode(String(child)),
        );
      }
    };
  }

  // The stock MiLearn boot page hides the real error in the title attribute.
  // This fixed overlay is intentionally visible so an old WebView can be
  // diagnosed without USB debugging.
  var showBootError = function (detail) {
    try {
      if (!w.document || !w.document.documentElement) return;
      var existing = w.document.getElementById('milearn-compat-error');
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

      var box = w.document.createElement('div');
      box.id = 'milearn-compat-error';
      box.setAttribute(
        'style',
        'position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;' +
          'background:#fff3f3;color:#8b1a1a;border:1px solid #e7a0a0;' +
          'border-radius:10px;padding:10px;font:12px/1.55 system-ui,sans-serif;' +
          'white-space:pre-wrap;word-break:break-word;box-shadow:0 4px 18px rgba(0,0,0,.18);',
      );
      var heading = w.document.createElement('strong');
      heading.textContent = 'MiLearn 启动错误';
      var body = w.document.createElement('div');
      body.textContent =
        String(detail) +
        '\nWebView: ' +
        (w.navigator && w.navigator.userAgent ? w.navigator.userAgent : 'unknown');
      box.appendChild(heading);
      box.appendChild(body);
      (w.document.body || w.document.documentElement).appendChild(box);
    } catch (error) {
      // Never let diagnostics hide the original failure.
    }
  };

  w.addEventListener(
    'error',
    function (event) {
      if (event && event.target && event.target !== w) {
        if (event.target.tagName === 'SCRIPT') {
          showBootError('应用脚本加载失败：' + (event.target.src || ''));
        }
        return;
      }
      if (event && event.message) {
        showBootError(event.message);
      }
    },
    true,
  );

  w.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason;
    showBootError(reason && reason.message ? reason.message : '初始化异常');
  });
})();
