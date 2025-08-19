;; Component Tracking Contract
;; Clarity v2
;; Tracks electronic components through supply chain with immutable records and oracle integration

;; Error codes
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-COMPONENT u101)
(define-constant ERR-INVALID-STAGE u102)
(define-constant ERR-PAUSED u103)
(define-constant ERR-ZERO-ADDRESS u104)
(define-constant ERR-ALREADY-EXISTS u105)
(define-constant ERR-INVALID-ORACLE u106)

;; Component status enum
(define-constant STATUS-MANUFACTURED u0)
(define-constant STATUS-TESTED u1)
(define-constant STATUS-SHIPPED u2)
(define-constant STATUS-ASSEMBLED u3)
(define-constant STATUS-REJECTED u4)

;; Admin and contract state
(define-data-var admin principal tx-sender)
(define-data-var paused bool false)
(define-data-var oracle principal 'SP000000000000000000002Q6VF78) ;; Default to burn address
(define-data-var component-counter uint u0)

;; Data structures
(define-map components
  { component-id: uint }
  {
    manufacturer: principal,
    serial-number: (string-utf8 64),
    specifications: (string-utf8 256),
    origin-timestamp: uint,
    current-owner: principal,
    current-stage: uint,
    last-update: uint,
    is-active: bool
  }
)

(define-map component-history
  { component-id: uint, update-index: uint }
  {
    stage: uint,
    owner: principal,
    timestamp: uint,
    metadata: (string-utf8 512)
  }
)

;; Private helper: is-admin
(define-private (is-admin)
  (is-eq tx-sender (var-get admin))
)

;; Private helper: ensure not paused
(define-private (ensure-not-paused)
  (asserts! (not (var-get paused)) (err ERR-PAUSED))
)

;; Private helper: is-valid-stage
(define-private (is-valid-stage (stage uint))
  (or (is-eq stage STATUS-MANUFACTURED)
      (is-eq stage STATUS-TESTED)
      (is-eq stage STATUS-SHIPPED)
      (is-eq stage STATUS-ASSEMBLED)
      (is-eq stage STATUS-REJECTED))
)

;; Transfer admin rights
(define-public (transfer-admin (new-admin principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq new-admin 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (var-set admin new-admin)
    (ok true)
  )
)

;; Set oracle principal
(define-public (set-oracle (new-oracle principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq new-oracle 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (var-set oracle new-oracle)
    (ok true)
  )
)

;; Pause/unpause the contract
(define-public (set-paused (pause bool))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (var-set paused pause)
    (ok pause)
  )
)

;; Register a new component
(define-public (register-component (serial-number (string-utf8 64)) (specifications (string-utf8 256)) (owner principal))
  (begin
    (ensure-not-paused)
    (asserts! (not (is-eq owner 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (let ((component-id (+ (var-get component-counter) u1)))
      (var-set component-counter component-id)
      (asserts! (is-none (map-get? components { component-id: component-id })) (err ERR-ALREADY-EXISTS))
      (map-set components
        { component-id: component-id }
        {
          manufacturer: tx-sender,
          serial-number: serial-number,
          specifications: specifications,
          origin-timestamp: block-height,
          current-owner: owner,
          current-stage: STATUS-MANUFACTURED,
          last-update: block-height,
          is-active: true
        }
      )
      (map-set component-history
        { component-id: component-id, update-index: u0 }
        {
          stage: STATUS-MANUFACTURED,
          owner: owner,
          timestamp: block-height,
          metadata: u"Component registered"
        }
      )
      (ok component-id)
    )
  )
)

;; Update component status (oracle or owner)
(define-public (update-component-status (component-id uint) (new-stage uint) (metadata (string-utf8 512)))
  (begin
    (ensure-not-paused)
    (asserts! (is-valid-stage new-stage) (err ERR-INVALID-STAGE))
    (let ((component (unwrap! (map-get? components { component-id: component-id }) (err ERR-INVALID-COMPONENT))))
      (asserts! (is-eq (get is-active component) true) (err ERR-INVALID-COMPONENT))
      (asserts! (or (is-eq tx-sender (get current-owner component))
                    (is-eq tx-sender (var-get oracle)))
                (err ERR-NOT-AUTHORIZED))
      (let ((update-index (+ (default-to u0 (map-get? component-history { component-id: component-id, update-index: u0 }) .update-index) u1)))
        (map-set components
          { component-id: component-id }
          (merge component {
            current-stage: new-stage,
            last-update: block-height,
            is-active: (not (is-eq new-stage STATUS-REJECTED))
          })
        )
        (map-set component-history
          { component-id: component-id, update-index: update-index }
          {
            stage: new-stage,
            owner: (get current-owner component),
            timestamp: block-height,
            metadata: metadata
          }
        )
        (ok true)
      )
    )
  )
)

;; Transfer component ownership
(define-public (transfer-component (component-id uint) (new-owner principal))
  (begin
    (ensure-not-paused)
    (asserts! (not (is-eq new-owner 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (let ((component (unwrap! (map-get? components { component-id: component-id }) (err ERR-INVALID-COMPONENT))))
      (asserts! (is-eq tx-sender (get current-owner component)) (err ERR-NOT-AUTHORIZED))
      (asserts! (get is-active component) (err ERR-INVALID-COMPONENT))
      (let ((update-index (+ (default-to u0 (map-get? component-history { component-id: component-id, update-index: u0 }) .update-index) u1)))
        (map-set components
          { component-id: component-id }
          (merge component { current-owner: new-owner, last-update: block-height })
        )
        (map-set component-history
          { component-id: component-id, update-index: update-index }
          {
            stage: (get current-stage component),
            owner: new-owner,
            timestamp: block-height,
            metadata: u"Ownership transferred"
          }
        )
        (ok true)
      )
    )
  )
)

;; Deactivate component (admin only)
(define-public (deactivate-component (component-id uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (let ((component (unwrap! (map-get? components { component-id: component-id }) (err ERR-INVALID-COMPONENT))))
      (asserts! (get is-active component) (err ERR-INVALID-COMPONENT))
      (map-set components
        { component-id: component-id }
        (merge component { is-active: false, last-update: block-height })
      )
      (ok true)
    )
  )
)

;; Read-only: get component details
(define-read-only (get-component (component-id uint))
  (ok (unwrap! (map-get? components { component-id: component-id }) (err ERR-INVALID-COMPONENT)))
)

;; Read-only: get component history
(define-read-only (get-component-history (component-id uint) (index uint))
  (ok (unwrap! (map-get? component-history { component-id: component-id, update-index: index }) (err ERR-INVALID-COMPONENT)))
)

;; Read-only: get component counter
(define-read-only (get-component-counter)
  (ok (var-get component-counter))
)

;; Read-only: get admin
(define-read-only (get-admin)
  (ok (var-get admin))
)

;; Read-only: get oracle
(define-read-only (get-oracle)
  (ok (var-get oracle))
)

;; Read-only: check if paused
(define-read-only (is-paused)
  (ok (var-get paused))
)