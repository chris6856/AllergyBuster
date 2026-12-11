/* YourHealthIQ website: menu, forms, "I want this" buttons. No tracking. */
(function () {
  // Messages go to the YourHealthIQ server, which emails them to the team.
  var CONTACT_URL = 'https://allergybuster-tips.allergybuster-tips.workers.dev/contact';

  // Mobile menu
  var toggle = document.querySelector('.nav-toggle');
  var links = document.querySelector('.nav-links');
  if (toggle && links) {
    toggle.addEventListener('click', function () {
      var open = links.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  // Year in footer
  var year = document.getElementById('year');
  if (year) {
    year.textContent = String(new Date().getFullYear());
  }

  function value(form, name) {
    var el = form.querySelector('[name="' + name + '"]');
    if (!el) {
      return '';
    }
    if (el.type === 'radio') {
      var checked = form.querySelector('[name="' + name + '"]:checked');
      return checked ? checked.value : '';
    }
    return (el.value || '').trim();
  }

  /**
   * Sends a form to the contact endpoint. buildMessage(form) returns the
   * message body; topic comes from the form's "topic" field.
   */
  function wireForm(form, buildMessage, okText) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var status = form.querySelector('.form-status');
      var btn = form.querySelector('button[type="submit"]');
      if (value(form, 'website')) {
        return; // honeypot: bots fill hidden fields
      }
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      var label = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Sending…';
      status.textContent = '';
      status.className = 'form-status';

      fetch(CONTACT_URL, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          firstName: value(form, 'firstName'),
          lastName: value(form, 'lastName'),
          email: value(form, 'email'),
          topic: value(form, 'topic'),
          site: 'yourhealthiq',
          message: buildMessage(form),
        }),
      })
        .then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok) {
              throw new Error(data.error || res.statusText);
            }
          });
        })
        .then(function () {
          status.textContent = okText;
          status.className = 'form-status success';
          form.reset();
          document.querySelectorAll('.want.picked').forEach(function (b) {
            b.classList.remove('picked');
            b.textContent = 'I want this';
          });
        })
        .catch(function () {
          status.textContent = "Sorry, that didn't send. Please try again in a few minutes, or email info@yourhealthiq.health.";
          status.className = 'form-status error';
        })
        .then(function () {
          btn.disabled = false;
          btn.textContent = label;
        });
    });
  }

  var contact = document.getElementById('contact-form');
  if (contact) {
    wireForm(
      contact,
      function (f) {
        return value(f, 'message');
      },
      "Thanks! Your message is on its way. We'll reply by email.",
    );
  }

  var ideas = document.getElementById('idea-form');
  if (ideas) {
    wireForm(
      ideas,
      function (f) {
        var parts = [];
        var product = value(f, 'product');
        var wants = value(f, 'wants');
        if (wants) {
          parts.push('Wants: ' + wants);
        }
        if (product) {
          parts.push('Product / barcode: ' + product);
        }
        parts.push(value(f, 'message'));
        return parts.join('\n\n');
      },
      'Thank you! We read every idea and finding.',
    );

    // "I want this": collect picks into the form and preselect "Feature idea".
    var wantsField = ideas.querySelector('[name="wants"]');
    document.querySelectorAll('.want').forEach(function (b) {
      b.addEventListener('click', function () {
        var picked = b.classList.toggle('picked');
        b.textContent = picked ? '✓ Added' : 'I want this';
        b.setAttribute('aria-pressed', picked ? 'true' : 'false');
        var names = [];
        document.querySelectorAll('.want.picked').forEach(function (p) {
          names.push(p.getAttribute('data-feature'));
        });
        wantsField.value = names.join(', ');
        var idea = ideas.querySelector('input[name="topic"][value="idea"]');
        if (picked && idea) {
          idea.checked = true;
        }
      });
    });
  }
})();
