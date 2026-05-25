import UIKit

final class KeyboardViewController: UIInputViewController, UITextFieldDelegate {
    private var dataSource = KeyboardDataSource()
    private let keyboardClipboard = KeyboardClipboard()
    private var visibleItems: [CopyItem] = []
    private var selectedItem: CopyItem?
    private var latestClipboard: LatestClipboard?

    private let searchField = UITextField()
    private let clipboardLabel = UILabel()
    private let statusLabel = UILabel()
    private let resultsStack = UIStackView()
    private let previewLabel = UILabel()
    private let imageCountLabel = UILabel()
    private let thumbnailsStack = UIStackView()

    override func viewDidLoad() {
        super.viewDidLoad()
        setupLayout()
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        reloadFromCache()
    }

    @objc private func searchChanged() {
        applySearch()
    }

    @objc private func switchKeyboard() {
        advanceToNextInputMode()
    }

    private func reloadFromCache() {
        dataSource = KeyboardDataSource()
        latestClipboard = try? AppGroupStore().loadLatestClipboard()
        if dataSource.loadError != nil {
            statusLabel.text = "无法读取共享缓存，请确认已启用完全访问"
        } else {
            statusLabel.text = "可离线使用已同步内容"
        }
        updateClipboardStatus()
        applySearch()
    }

    private func applySearch() {
        visibleItems = dataSource.search(searchField.text ?? "")
        selectedItem = visibleItems.first
        renderResults()
        renderSelectedItem()
    }

    private func setupLayout() {
        view.backgroundColor = .systemBackground
        view.heightAnchor.constraint(greaterThanOrEqualToConstant: 258).isActive = true

        searchField.placeholder = "搜索标题或正文"
        searchField.borderStyle = .roundedRect
        searchField.clearButtonMode = .whileEditing
        searchField.returnKeyType = .search
        searchField.delegate = self
        searchField.addTarget(self, action: #selector(searchChanged), for: .editingChanged)

        let nextButton = UIButton(type: .system)
        nextButton.setTitle("切换", for: .normal)
        nextButton.accessibilityLabel = "切换键盘"
        nextButton.addTarget(self, action: #selector(switchKeyboard), for: .touchUpInside)
        nextButton.widthAnchor.constraint(equalToConstant: 42).isActive = true

        let searchRow = UIStackView(arrangedSubviews: [searchField, nextButton])
        searchRow.axis = .horizontal
        searchRow.spacing = 8
        searchRow.alignment = .fill

        configureInfoLabel(clipboardLabel)
        configureInfoLabel(statusLabel)
        statusLabel.textColor = .secondaryLabel

        resultsStack.axis = .vertical
        resultsStack.spacing = 2

        previewLabel.font = .preferredFont(forTextStyle: .footnote)
        previewLabel.textColor = .label
        previewLabel.numberOfLines = 2
        previewLabel.setContentCompressionResistancePriority(.defaultLow, for: .vertical)

        imageCountLabel.font = .preferredFont(forTextStyle: .caption1)
        imageCountLabel.textColor = .secondaryLabel

        thumbnailsStack.axis = .horizontal
        thumbnailsStack.spacing = 6
        thumbnailsStack.alignment = .center
        thumbnailsStack.heightAnchor.constraint(equalToConstant: 34).isActive = true

        let rootStack = UIStackView(arrangedSubviews: [
            searchRow,
            clipboardLabel,
            statusLabel,
            resultsStack,
            previewLabel,
            imageCountLabel,
            thumbnailsStack
        ])
        rootStack.axis = .vertical
        rootStack.spacing = 5
        rootStack.translatesAutoresizingMaskIntoConstraints = false

        view.addSubview(rootStack)
        NSLayoutConstraint.activate([
            rootStack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            rootStack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            rootStack.topAnchor.constraint(equalTo: view.topAnchor, constant: 8),
            rootStack.bottomAnchor.constraint(lessThanOrEqualTo: view.bottomAnchor, constant: -6)
        ])
    }

    private func configureInfoLabel(_ label: UILabel) {
        label.font = .preferredFont(forTextStyle: .caption1)
        label.numberOfLines = 1
        label.adjustsFontSizeToFitWidth = true
        label.minimumScaleFactor = 0.85
    }

    private func updateClipboardStatus() {
        if let latestClipboard {
            if latestClipboard.kind == "text",
               let text = latestClipboard.text?.trimmingCharacters(in: .whitespacesAndNewlines),
               !text.isEmpty {
                clipboardLabel.text = "共享剪贴板文本：\(text)"
                return
            }
            if latestClipboard.kind == "image" {
                clipboardLabel.text = "共享剪贴板：图片已同步，请从复制项中复制图片"
                return
            }
        }

        let pasteboard = UIPasteboard.general
        if pasteboard.hasImages {
            clipboardLabel.text = "iPhone 剪贴板：已有图片，可在目标应用粘贴"
        } else if pasteboard.hasStrings {
            clipboardLabel.text = "iPhone 剪贴板：已有文本"
        } else {
            clipboardLabel.text = "iPhone 剪贴板：无可读内容或未授权"
        }
    }

    private func renderResults() {
        resultsStack.arrangedSubviews.forEach { view in
            resultsStack.removeArrangedSubview(view)
            view.removeFromSuperview()
        }

        guard !visibleItems.isEmpty else {
            let emptyLabel = UILabel()
            emptyLabel.text = "暂无匹配内容"
            emptyLabel.font = .preferredFont(forTextStyle: .footnote)
            emptyLabel.textColor = .secondaryLabel
            resultsStack.addArrangedSubview(emptyLabel)
            return
        }

        for (index, item) in visibleItems.enumerated() {
            let button = UIButton(type: .system)
            button.tag = index
            button.contentHorizontalAlignment = .leading
            button.titleLabel?.font = .preferredFont(forTextStyle: .footnote)
            button.titleLabel?.lineBreakMode = .byTruncatingTail
            button.setTitle(rowTitle(for: item), for: .normal)
            button.backgroundColor = item.id == selectedItem?.id ? .secondarySystemFill : .clear
            button.layer.cornerRadius = 6
            button.contentEdgeInsets = UIEdgeInsets(top: 6, left: 8, bottom: 6, right: 8)
            button.heightAnchor.constraint(equalToConstant: 32).isActive = true
            button.addTarget(self, action: #selector(itemTapped(_:)), for: .touchUpInside)
            resultsStack.addArrangedSubview(button)
        }
    }

    private func rowTitle(for item: CopyItem) -> String {
        if item.images.isEmpty {
            return "\(item.title)  \(item.text)"
        }
        return "\(item.title)  \(item.text)  · \(item.images.count)图"
    }

    @objc private func itemTapped(_ sender: UIButton) {
        guard sender.tag >= 0, sender.tag < visibleItems.count else {
            return
        }

        let item = visibleItems[sender.tag]
        selectedItem = item
        textDocumentProxy.insertText(item.text)

        if item.images.isEmpty {
            statusLabel.text = "已插入文本"
        } else {
            let result = keyboardClipboard.copyFirstImage(from: item, hasFullAccess: hasFullAccess)
            statusLabel.text = result.message
            updateClipboardStatus()
        }

        renderResults()
        renderSelectedItem()
    }

    private func renderSelectedItem() {
        guard let selectedItem else {
            previewLabel.text = "未选择内容"
            imageCountLabel.text = "图片 0"
            renderThumbnails(for: [])
            return
        }

        previewLabel.text = selectedItem.text.isEmpty ? "无正文" : selectedItem.text
        imageCountLabel.text = "图片 \(selectedItem.images.count)"
        renderThumbnails(for: selectedItem.images)
    }

    private func renderThumbnails(for images: [CopyImage]) {
        thumbnailsStack.arrangedSubviews.forEach { view in
            thumbnailsStack.removeArrangedSubview(view)
            view.removeFromSuperview()
        }

        for image in images.prefix(5) {
            let imageView = UIImageView()
            imageView.contentMode = .scaleAspectFill
            imageView.clipsToBounds = true
            imageView.layer.cornerRadius = 4
            imageView.backgroundColor = .tertiarySystemFill
            imageView.widthAnchor.constraint(equalToConstant: 34).isActive = true
            imageView.heightAnchor.constraint(equalToConstant: 34).isActive = true
            imageView.image = thumbnail(for: image)
            thumbnailsStack.addArrangedSubview(imageView)
        }
    }

    private func thumbnail(for image: CopyImage) -> UIImage? {
        let cache = ImageCache()
        guard let thumbnailURL = try? cache.existingThumbnailURL(for: image) else {
            return nil
        }
        return UIImage(contentsOfFile: thumbnailURL.path)
    }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        textField.resignFirstResponder()
        return true
    }
}
